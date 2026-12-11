import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { workAsyncStorage } from "next/dist/server/app-render/work-async-storage.external";
import { workUnitAsyncStorage } from "next/dist/server/app-render/work-unit-async-storage.external";
import prisma from "@/lib/prisma";
import { createSession } from "@/lib/auth/session";
import { SESSION_COOKIE_NAME } from "@/lib/auth/cookie";
import { POST } from "@/app/api/admin/billing/pro-pricing/route";
import { changeProPrice } from "./adminProPricing.service";
import { confirmTestProPayment } from "./testProConfirmation.service";

const path = "/api/admin/billing/pro-pricing";
async function postAs(userId: string | null, payload: object) {
  const token = userId ? await createSession(userId) : undefined;
  const cookies = {
    get(name: string) { return token && name === SESSION_COOKIE_NAME ? { name, value: token } : undefined; },
  };
  const request = new NextRequest(`http://localhost${path}`, { method: "POST", body: JSON.stringify(payload) });
  return workAsyncStorage.run({ route: path, page: path, incrementalCache: {} } as never, () =>
    workUnitAsyncStorage.run({ type: "request", phase: "action", cookies, userspaceMutableCookies: cookies } as never, () => POST(request)));
}

test("PRO price editor authorizes, serializes and audits changes without changing paid terms", async () => {
  const url = new URL(process.env.DATABASE_URL ?? "");
  assert.equal(process.env.APP_ENV, "test");
  assert.ok(["localhost", "127.0.0.1"].includes(url.hostname));
  assert.equal(url.pathname, "/billing_test");
  const actor = await prisma.user.create({ data: { email: `${randomUUID()}@example.test`, role: "ADMIN" } });
  const owner = await prisma.user.create({ data: { email: `${randomUUID()}@example.test` } });
  const business = await prisma.business.create({ data: { ownerUserId: owner.id, name: "Synthetic F1 business" } });
  const plan = await prisma.plan.create({ data: { code: "business_pro", name: "PRO", price: "59.00", interval: "MONTH" } });
  const other = await prisma.plan.create({ data: { code: `test_${randomUUID()}`, name: "Other", price: "10.00" } });
  try {
    const input = { planId: plan.id, expectedPrice: "59.00", expectedUpdatedAt: plan.updatedAt.toISOString(), price: "64.00", reason: "Synthetic price change" };
    assert.equal((await postAs(null, input)).status, 403);
    assert.equal((await postAs(owner.id, input)).status, 403);
    await assert.rejects(changeProPrice(input, owner.id), /FORBIDDEN/);
    for (const price of ["0", "-1", "1.001", "1000001", "NaN", "1e2"]) {
      assert.equal((await postAs(actor.id, { ...input, price })).status, 400);
    }
    assert.equal((await postAs(actor.id, { ...input, reason: " " })).status, 400);
    assert.equal((await postAs(actor.id, { ...input, planId: other.id })).status, 404);
    const now = new Date("2027-01-15T10:00:00Z");
    const payment = { businessId: business.id, planId: plan.id, amount: "59.00", paymentReference: `qa_${randomUUID().replaceAll("-", "")}` };
    const paid = await confirmTestProPayment(payment, actor.id, now);
    const account = await prisma.billingAccount.findUniqueOrThrow({ where: { businessId: business.id } });
    const results = await Promise.all([postAs(actor.id, input), postAs(actor.id, { ...input, price: "65.00" })]);
    assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
    const current = await prisma.plan.findUniqueOrThrow({ where: { id: plan.id } });
    const history = await prisma.adminAuditLog.findMany({ where: { entityType: "PLAN", entityId: plan.id } });
    assert.equal(history.length, 1);
    assert.equal(history[0].actorId, actor.id);
    assert.deepEqual(history[0].before, { price: "59.00" });
    assert.deepEqual(history[0].after, { price: current.price.toFixed(2) });
    assert.equal(history[0].reason, input.reason);
    const unchanged = await changeProPrice({ ...input, price: current.price.toFixed(2), expectedPrice: current.price.toFixed(2), expectedUpdatedAt: current.updatedAt.toISOString() }, actor.id);
    assert.equal(unchanged.changed, false);
    assert.equal(await prisma.adminAuditLog.count({ where: { entityType: "PLAN", entityId: plan.id } }), 1);
    assert.equal((await prisma.subscription.findUniqueOrThrow({ where: { id: paid.subscriptionId } })).currentPeriodEnd.toISOString(), paid.paidUntil);
    assert.equal((await prisma.billingAccount.findUniqueOrThrow({ where: { id: account.id } })).depositBalance.toFixed(2), "0.00");
    assert.equal((await confirmTestProPayment(payment, actor.id, now)).paidUntil, paid.paidUntil);
    await assert.rejects(confirmTestProPayment({ ...payment, paymentReference: `qa_${randomUUID().replaceAll("-", "")}` }, actor.id, now), /INVALID_PAYMENT/);
  } finally {
    await prisma.adminAuditLog.deleteMany({ where: { actorId: actor.id } });
    await prisma.business.delete({ where: { id: business.id } });
    await prisma.plan.deleteMany({ where: { id: { in: [plan.id, other.id] } } });
    await prisma.user.deleteMany({ where: { id: { in: [actor.id, owner.id] } } });
    await prisma.$disconnect();
  }
});
