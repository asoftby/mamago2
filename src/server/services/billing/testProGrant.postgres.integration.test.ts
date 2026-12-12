import { confirmTestProPayment } from "./testProConfirmation.service";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { workAsyncStorage } from "next/dist/server/app-render/work-async-storage.external";
import { workUnitAsyncStorage } from "next/dist/server/app-render/work-unit-async-storage.external";
import prisma from "@/lib/prisma";
import { createSession } from "@/lib/auth/session";
import { SESSION_COOKIE_NAME } from "@/lib/auth/cookie";
import { POST } from "@/app/api/admin/billing/pro-test-grant/route";

const path = "/api/admin/billing/pro-test-grant";
const origin = "https://admin.mamago.by";
async function postAs(userId: string | null, payload: object, overrides: Record<string, string | null> = {}) {
  const token = userId ? await createSession(userId) : undefined;
  const cookies = {
    get(name: string) { return token && name === SESSION_COOKIE_NAME ? { name, value: token } : undefined; },
  };
  const headers = new Headers({ origin, host: "admin.mamago.by", "sec-fetch-site": "same-origin", "content-type": "application/json" });
  for (const [name, value] of Object.entries(overrides)) {
    if (value === null) headers.delete(name);
    else headers.set(name, value);
  }
  // Standalone Next builds the request URL from its internal host/port.
  const request = new NextRequest(`https://127.0.0.1:3000${path}`, { method: "POST", headers, body: JSON.stringify(payload) });
  return workAsyncStorage.run({ route: path, page: path, incrementalCache: {} } as never, () =>
    workUnitAsyncStorage.run({ type: "request", phase: "action", cookies, userspaceMutableCookies: cookies } as never, () => POST(request)));
}

test("manual test PRO is an audited trial with no payment, bonus or duplicate entitlement", async () => {
  const url = new URL(process.env.DATABASE_URL ?? "");
  assert.equal(process.env.APP_ENV, "test");
  assert.ok(["localhost", "127.0.0.1"].includes(url.hostname));
  assert.equal(url.pathname, "/billing_test");
  const admin = await prisma.user.create({ data: { email: randomUUID()+"@example.test", role: "ADMIN" } });
  const owner = await prisma.user.create({ data: { email: randomUUID()+"@example.test" } });
  const business = await prisma.business.create({ data: { name: "Synthetic grant", ownerUserId: owner.id } });
  const plan = await prisma.plan.create({ data: { code: "business_pro_yearly", name: "Annual", interval: "YEAR", price: 590 } });
  try {
    const input = { businessId: business.id, planId: plan.id, requestId: randomUUID(), reason: "Synthetic trial",
      endsAt: new Date(Date.now()+86400000).toISOString() };
    assert.equal((await postAs(owner.id, input)).status, 403);
    assert.equal((await postAs(admin.id, input, { origin: "https://other.invalid" })).status, 403);
    assert.equal((await postAs(admin.id, { ...input, reason: " " })).status, 400);
    assert.equal((await postAs(admin.id, { ...input, endsAt: new Date(0).toISOString() })).status, 409);
    assert.equal(await prisma.billingAccount.count({ where: { businessId: business.id } }), 0);
    const results = await Promise.all([postAs(admin.id, input), postAs(admin.id, input)]);
    assert.deepEqual(results.map(r => r.status), [200, 200]);
    const bodies = await Promise.all(results.map(r => r.json()));
    assert.equal(bodies.filter(b => b.replay).length, 1);
    assert.equal(bodies[0].id, bodies[1].id);
    assert.equal((await postAs(admin.id, { ...input, reason: "changed" })).status, 409);
    assert.equal((await postAs(admin.id, { ...input, requestId: randomUUID() })).status, 409);
    const account = await prisma.billingAccount.findUniqueOrThrow({ where: { businessId: business.id } });
    await assert.rejects(confirmTestProPayment({
      businessId: business.id, planId: plan.id, amount: "590.00", paymentReference: "qa_" + randomUUID(),
    }, admin.id), /CONFLICT/);
    assert.equal(account.depositBalance.toNumber(), 0);
    assert.equal(await prisma.billingTransaction.count({ where: { billingAccountId: account.id } }), 0);
    const trial = await prisma.subscription.findUniqueOrThrow({ where: { id: bodies[0].id } });
    assert.equal(trial.status, "TRIALING");
    assert.equal(trial.autoRenew, false);
    assert.equal(trial.trialEnd?.toISOString(), input.endsAt);
    assert.equal(await prisma.adminAuditLog.count({ where: { actorId: admin.id, entityId: trial.id } }), 1);
    await prisma.subscription.update({ where: { id: trial.id }, data: { status: "ACTIVE" } });
    assert.equal((await postAs(admin.id, { ...input, requestId: randomUUID() })).status, 409);
    assert.equal(await prisma.subscription.count({ where: { billingAccountId: account.id } }), 1);
    // Distinct business locks must still enforce one global request ID.
    const owners = await Promise.all(["A", "B"].map(() =>
      prisma.user.create({ data: { email: randomUUID() + "@example.test" } })));
    const pair = await Promise.all(owners.map(({ id }) =>
      prisma.business.create({ data: { name: "Synthetic grant", ownerUserId: id } })));
    const ids = pair.map(row => row.id);
    try {
      const requestId = randomUUID();
      const grants = await Promise.all(ids.map(businessId =>
        postAs(admin.id, { ...input, businessId, requestId })));
      assert.deepEqual(grants.map(result => result.status).sort(), [200, 409]);
      assert.equal(await prisma.billingAccount.count({ where: { businessId: { in: ids } } }), 1);
      assert.equal(await prisma.subscription.count({
        where: { billingAccount: { businessId: { in: ids } } },
      }), 1);
    } finally {
      await prisma.business.deleteMany({ where: { id: { in: ids } } });
      await prisma.user.deleteMany({ where: { id: { in: owners.map(row => row.id) } } });
    }
    process.env.APP_ENV = "prod";
    try { assert.equal((await postAs(admin.id, input)).status, 404); }
    finally { process.env.APP_ENV = "test"; }
  } finally {
    await prisma.adminAuditLog.deleteMany({ where: { actorId: admin.id } });
    await prisma.business.delete({ where: { id: business.id } });
    await prisma.plan.delete({ where: { id: plan.id } });
    await prisma.user.deleteMany({ where: { id: { in: [admin.id, owner.id] } } });
    await prisma.$disconnect();
  }
});
