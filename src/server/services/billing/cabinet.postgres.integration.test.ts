import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { workAsyncStorage } from "next/dist/server/app-render/work-async-storage.external";
import { workUnitAsyncStorage } from "next/dist/server/app-render/work-unit-async-storage.external";
import prisma from "@/lib/prisma";
import { createSession } from "@/lib/auth/session";
import { SESSION_COOKIE_NAME } from "@/lib/auth/cookie";
import { POST } from "@/app/api/support/threads/route";
const path = "/api/support/threads";
const origin = "https://business.mamago.by";
async function postAs(userId: string | null, payload: object, overrides: Record<string, string | null> = {}) {
  const token = userId ? await createSession(userId) : undefined;
  const cookies = {
    get(name: string) { return token && name === SESSION_COOKIE_NAME ? { name, value: token } : undefined; },
  };
  const headers = new Headers({ origin, host: "business.mamago.by", "sec-fetch-site": "same-origin", "content-type": "application/json" });
  for (const [name, value] of Object.entries(overrides)) {
    if (value === null) headers.delete(name);
    else headers.set(name, value);
  }
  // Standalone Next builds the request URL from its internal host/port.
  const request = new NextRequest(`https://127.0.0.1:3000${path}`, { method: "POST", headers, body: JSON.stringify(payload) });
  return workAsyncStorage.run({ route: path, page: path, incrementalCache: {} } as never, () =>
    workUnitAsyncStorage.run({ type: "request", phase: "action", cookies, userspaceMutableCookies: cookies } as never, () => POST(request)));
}
import { currentPlan, proOffers } from "./cabinet";

test("verified owners can ask for an invoice without activating PRO or moving money", async () => {
  const url = new URL(process.env.DATABASE_URL ?? "");
  assert.equal(process.env.APP_ENV, "test");
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, "/gate");
  const owner = await prisma.user.create({ data: { email: randomUUID() + "@example.test" } });
  const business = await prisma.business.create({ data: {
    name: "Synthetic cabinet", ownerUserId: owner.id, verificationStatus: "APPROVED", operationalStatus: "ACTIVE",
    members: { create: { userId: owner.id, role: "OWNER" } },
  } });
  const businessId = business.id;
  // Migrated PRO plans stay hidden until launch.
  assert.deepEqual(await proOffers(), []);
  await prisma.plan.update({ where: { code: "business_pro" }, data: { isVisible: true } });
  await prisma.plan.update({ where: { code: "business_pro_yearly" }, data: { isVisible: true, price: "490.00" } });
  assert.equal((await currentPlan(businessId)).name, "FREE");
  assert.deepEqual((await proOffers()).map(o => o.price), ["59.00", "490.00"]);
  const payload = { businessId, requestKey: randomUUID(), invoice: { code: "business_pro", price: "59.00" } };
  assert.equal((await postAs(owner.id, { ...payload, businessId: "other" })).status, 403);
  assert.equal((await postAs(owner.id, { ...payload, invoice: { code: "business_pro", price: "1.00" } })).status, 409);
  assert.equal((await postAs(owner.id, payload)).status, 201);
  assert.equal((await postAs(owner.id, payload)).status, 201);
  assert.equal(await prisma.supportThread.count({ where: { businessId } }), 1);
  assert.equal((await postAs(owner.id, { businessId, requestKey: randomUUID(), invoice: { code: "advertising" } })).status, 201);
  assert.equal(await prisma.supportThread.count({ where: { businessId } }), 2);
  assert.equal(await prisma.billingAccount.count({ where: { businessId } }), 0);
  assert.equal((await currentPlan(businessId)).name, "FREE");
});
