/**
 * Real PostgreSQL: один человек, несколько компаний (#1217).
 * Заявка второй компании должна быть видна, открываться по ссылке и не уходить чужим.
 *
 * DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5434/mamago_birthday_it \
 *   node --conditions=react-server --import ./scripts/testing/next-server-action-imports.mjs --import tsx --test \
 *   src/server/business/activeBusiness.postgres.integration.test.ts
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { NextRequest } from "next/server";
import { workAsyncStorage } from "next/dist/server/app-render/work-async-storage.external";
import { workUnitAsyncStorage } from "next/dist/server/app-render/work-unit-async-storage.external";
import { GET as openLink, POST as switchCompany } from "@/app/api/business/active-company/route";
import { GET as activity } from "@/app/api/business/bookings/[id]/activity/route";
import { GET as inbox } from "@/app/api/business/bookings/inbox/route";
import { GET as menuBadges } from "@/app/api/business/menu-badges/route";
import { SESSION_COOKIE_NAME } from "@/lib/auth/cookie";
import { createSession } from "@/lib/auth/session";
import prisma from "@/lib/prisma";
import { getPartnerCabinetBusiness, listCabinetBusinesses } from "@/server/permissions/business-permissions";
import { ACTIVE_BUSINESS_COOKIE_NAME } from "./activeBusinessCookie";

const url = new URL(process.env.DATABASE_URL ?? "http://invalid");
if (!["localhost", "127.0.0.1"].includes(url.hostname)) {
  throw new Error("Active business tests require disposable localhost PostgreSQL");
}
after(async () => prisma.$disconnect());

/** Runs a route the way Next does, with the given cookies visible to cookies(). */
function asUser<T>(jar: Record<string, string>, run: () => Promise<T>): Promise<T> {
  const cookies = { get: (name: string) => (jar[name] ? { name, value: jar[name] } : undefined) };
  return workAsyncStorage.run({ route: "/test", page: "/test", incrementalCache: {} } as never, () =>
    workUnitAsyncStorage.run({ type: "request", phase: "action", cookies, userspaceMutableCookies: cookies } as never, run));
}
const req = (path: string, body?: unknown) => new NextRequest(`http://localhost${path}`, body === undefined
  ? { headers: { host: "localhost" } }
  : { method: "POST", headers: { host: "localhost", "content-type": "application/json" }, body: JSON.stringify(body) });

async function fixture() {
  const run = randomUUID().slice(0, 8);
  const user = (name: string) => prisma.user.create({ data: { email: `active-${name}-${run}@example.test` } });
  const [owner, otherOwner, stranger] = await Promise.all([user("owner"), user("other"), user("stranger")]);
  const business = (name: string, ownerUserId: string) => prisma.business.create({
    data: { name: `${name} ${run}`, ownerUserId, operationalStatus: "ACTIVE", verificationStatus: "APPROVED" },
  });
  const [first, second, foreign] = await Promise.all([
    business("First", owner.id), business("Second", otherOwner.id), business("Foreign", stranger.id)]);
  await prisma.businessMember.createMany({ data: [
    { businessId: first.id, userId: owner.id, role: "OWNER", createdAt: new Date("2026-01-01") },
    { businessId: second.id, userId: owner.id, role: "MANAGER", createdAt: new Date("2026-02-01") },
    { businessId: foreign.id, userId: stranger.id, role: "OWNER" },
  ] });
  const booking = (businessId: string) => prisma.bookingRequest.create({ data: {
    businessId, publicationType: "EVENT", kind: "STANDARD", status: "NEW",
    customerName: "Synthetic", customerPhone: "+375290000000",
  } });
  const [inSecond, inForeign] = await Promise.all([booking(second.id), booking(foreign.id)]);
  const session = { [SESSION_COOKIE_NAME]: await createSession(owner.id) };
  return { owner, first, second, foreign, inSecond, inForeign, session };
}
const cookieOf = (res: Response) => res.headers.get("set-cookie")?.match(new RegExp(`${ACTIVE_BUSINESS_COOKIE_NAME}=([^;]+)`))?.[1];

test("the second company's request is counted, reachable after switching, and never leaks a foreign one", async () => {
  const f = await fixture();
  const list = async (jar: Record<string, string>) =>
    (await (await asUser(jar, () => inbox(req("/api/business/bookings/inbox?tab=action")))).json()).items.map((i: { id: string }) => i.id);

  // Default cabinet = first company: the request is not in the list, but it is counted.
  assert.deepEqual(await list(f.session), []);
  const badges = await (await asUser(f.session, () => menuBadges(req("/api/business/menu-badges?companies=1")))).json();
  assert.deepEqual(badges.otherCompanies, { [f.second.id]: 1 });

  const switched = await asUser(f.session, () => switchCompany(req("/api/business/active-company", { businessId: f.second.id })));
  assert.equal(switched.status, 200);
  assert.equal(cookieOf(switched), f.second.id);
  const jar = { ...f.session, [ACTIVE_BUSINESS_COOKIE_NAME]: f.second.id };
  assert.deepEqual(await list(jar), [f.inSecond.id]);

  const denied = await asUser(f.session, () => switchCompany(req("/api/business/active-company", { businessId: f.foreign.id })));
  assert.equal(denied.status, 404);
  assert.equal(cookieOf(denied), undefined);
  // A forged cookie is only a hint: membership decides.
  assert.deepEqual(await list({ ...f.session, [ACTIVE_BUSINESS_COOKIE_NAME]: f.foreign.id }), []);
});

test("a notification link opens the request's own company; a foreign request changes nothing", async () => {
  const f = await fixture();
  const open = (id: string, extra = "") =>
    asUser(f.session, () => openLink(req(`/api/business/active-company?tab=action&request=${id}${extra}`)));
  const own = await open(f.inSecond.id, "&next=https://evil.example");
  assert.equal(own.status, 303);
  assert.equal(cookieOf(own), f.second.id);
  assert.match(own.headers.get("location") ?? "", /\/bookings\?tab=action&request=[^&]+&company=1$/);
  assert.equal(cookieOf(await open(f.inForeign.id)), undefined);
});

test("actions on a request use the request's company, whichever cabinet is open", async () => {
  const f = await fixture();
  const call = (id: string) => asUser(f.session, () => activity(req("/x"), { params: Promise.resolve({ id }) }));
  assert.equal((await call(f.inSecond.id)).status, 200);
  assert.equal((await call(f.inForeign.id)).status, 404);
});

test("default and fallback: oldest working company, no request scope needed", async () => {
  const f = await fixture();
  assert.equal((await getPartnerCabinetBusiness(f.owner.id))?.id, f.first.id);
  await prisma.business.update({ where: { id: f.first.id }, data: { operationalStatus: "DISABLED" } });
  assert.equal((await getPartnerCabinetBusiness(f.owner.id))?.id, f.second.id, "a disabled company must not hide a working one");
  assert.deepEqual((await listCabinetBusinesses(f.owner.id)).map((b) => b.id), [f.second.id]);
  // Losing access to the remembered company falls back instead of locking the cabinet.
  await prisma.business.update({ where: { id: f.first.id }, data: { operationalStatus: "ACTIVE" } });
  await prisma.businessMember.updateMany({ where: { businessId: f.second.id, userId: f.owner.id }, data: { isActive: false } });
  const jar = { ...f.session, [ACTIVE_BUSINESS_COOKIE_NAME]: f.second.id };
  assert.equal((await asUser(jar, () => getPartnerCabinetBusiness(f.owner.id)))?.id, f.first.id);
});
