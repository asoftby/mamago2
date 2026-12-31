import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { workAsyncStorage } from "next/dist/server/app-render/work-async-storage.external";
import { workUnitAsyncStorage } from "next/dist/server/app-render/work-unit-async-storage.external";
import prisma from "@/lib/prisma";
import { createSession } from "@/lib/auth/session";
import { SESSION_COOKIE_NAME } from "@/lib/auth/cookie";
import { POST } from "@/app/api/admin/billing/pro-test-confirmation/route";
import { recalculateDepositBalance } from "./billingAccount.service";
import { confirmTestProPayment } from "./testProConfirmation.service";

const path = "/api/admin/billing/pro-test-confirmation";
const reference = () => `qa_${randomUUID().replaceAll("-", "")}`;

async function postAs(userId: string | null, payload: object) {
  const token = userId ? await createSession(userId) : undefined;
  const cookies = {
    get(name: string) { return token && name === SESSION_COOKIE_NAME ? { name, value: token } : undefined; },
  };
  const request = new NextRequest(`http://localhost${path}`, { method: "POST", body: JSON.stringify(payload) });
  return workAsyncStorage.run({ route: path, page: path, incrementalCache: {} } as never, () =>
    workUnitAsyncStorage.run({ type: "request", phase: "action", cookies, userspaceMutableCookies: cookies } as never, () => POST(request)));
}

test("synthetic PRO confirmation is admin-only, idempotent and outside the advertising deposit", async () => {
  const actor = await prisma.user.create({ data: { email: `${randomUUID()}@example.test`, role: "ADMIN" } });
  const owners: { id: string }[] = [];
  for (let i = 0; i < 3; i++) owners.push(await prisma.user.create({ data: { email: `${randomUUID()}@example.test` } }));
  const businesses = await Promise.all(owners.map(owner =>
    prisma.business.create({ data: { ownerUserId: owner.id, name: "Synthetic PRO confirmation" } })));
  const originalQuarter = await prisma.plan.findUniqueOrThrow({ where: { code: "business_pro_quarter" } });
  const originalYearly = await prisma.plan.findUniqueOrThrow({ where: { code: "business_pro_yearly" } });
  const monthly = await prisma.plan.update({ where: { code: "business_pro_quarter" }, data: { price: "59.00" } });
  const yearly = await prisma.plan.update({ where: { code: "business_pro_yearly" }, data: { price: "566.00" } });
  try {
    const first = { businessId: businesses[0].id, planId: monthly.id, amount: "59.00", paymentReference: reference() };
    const annual = { businessId: businesses[2].id, planId: yearly.id, amount: "566.00", paymentReference: reference() };
    assert.equal((await postAs(null, { ...first, currency: "BYN" })).status, 403);
    assert.equal((await postAs(owners[0].id, { ...first, currency: "BYN" })).status, 403);
    assert.equal(await prisma.billingAccount.count({ where: { businessId: first.businessId } }), 0);
    await assert.rejects(confirmTestProPayment(first, owners[0].id), /NOT_FOUND/);

    const start = new Date("2027-01-30T22:30:45.123Z");
    const confirmations = await Promise.all([
      confirmTestProPayment(first, actor.id, start), confirmTestProPayment(first, actor.id, start),
    ]);
    assert.equal(confirmations.filter(result => result.replay).length, 1);
    assert.equal(confirmations[0].transactionId, confirmations[1].transactionId);
    assert.equal(confirmations[0].paidUntil, "2027-04-29T22:30:45.123Z");
    const account = await prisma.billingAccount.findUniqueOrThrow({ where: { businessId: first.businessId } });
    assert.equal(account.depositBalance.toFixed(2), "0.00");
    assert.equal(await prisma.subscription.count({ where: { billingAccountId: account.id } }), 1);
    assert.equal(await prisma.adminAuditLog.count({ where: { entityId: confirmations[0].transactionId } }), 1);
    assert.equal((await prisma.billingTransaction.findUniqueOrThrow({ where: { id: confirmations[0].transactionId } })).affectsAdvertisingDeposit, false);
    assert.equal(await recalculateDepositBalance(account.id), 0);

    await assert.rejects(confirmTestProPayment({ ...first, businessId: businesses[1].id }, actor.id, start), /CONFLICT/);
    await assert.rejects(confirmTestProPayment({ ...first, amount: "58.99" }, actor.id, start), /CONFLICT/);
    assert.equal(await prisma.billingAccount.count({ where: { businessId: businesses[1].id } }), 0);
    await prisma.plan.update({ where: { id: monthly.id }, data: { price: "64.00" } });
    assert.equal((await confirmTestProPayment(first, actor.id, start)).paidUntil, confirmations[0].paidUntil);
    await assert.rejects(confirmTestProPayment({ ...first, paymentReference: reference() }, actor.id, start), /INVALID_PAYMENT/);

    const renewal = await confirmTestProPayment({ ...first, amount: "64.00", paymentReference: reference() }, actor.id, new Date("2027-02-15T10:00:00Z"));
    assert.equal(renewal.subscriptionId, confirmations[0].subscriptionId);
    assert.equal(renewal.paidUntil, "2027-07-29T22:30:45.123Z");
    const late = await confirmTestProPayment({ ...first, amount: "64.00", paymentReference: reference() }, actor.id, new Date("2027-09-04T10:00:00Z"));
    assert.notEqual(late.subscriptionId, renewal.subscriptionId);
    assert.equal(late.paidUntil, "2027-12-04T10:00:00.000Z");

    assert.equal(await prisma.billingTransaction.count({
      where: { billingAccountId: account.id, type: "BONUS_CREDIT" },
    }), 0);
    const annualStart = new Date("2028-02-28T22:30:00Z");
    const [leap, duplicate] = await Promise.all([
      confirmTestProPayment(annual, actor.id, annualStart), confirmTestProPayment(annual, actor.id, annualStart),
    ]);
    assert.notEqual(leap.replay, duplicate.replay);
    assert.equal(leap.transactionId, duplicate.transactionId);
    assert.equal(leap.paidUntil, "2029-02-27T22:30:00.000Z");
    const routed = await postAs(actor.id, { ...annual, currency: "BYN" });
    assert.equal(routed.status, 200);
    assert.deepEqual(await routed.json(), { ...leap, replay: true });
    const annualAccount = await prisma.billingAccount.findUniqueOrThrow({ where: { businessId: annual.businessId } });
    const bonuses = await prisma.billingTransaction.findMany({
      where: { billingAccountId: annualAccount.id, type: "BONUS_CREDIT" },
    });
    assert.equal(bonuses.length, 1);
    assert.equal(bonuses[0].amount.toFixed(2), "50.00");
    assert.equal(bonuses[0].currency, "BYN");
    assert.equal(bonuses[0].status, "SUCCEEDED");
    assert.equal(bonuses[0].parentTransactionId, leap.transactionId);
    assert.equal(bonuses[0].affectsAdvertisingDeposit, true);
    assert.equal(annualAccount.depositBalance.toFixed(2), "50.00");
    assert.equal(await recalculateDepositBalance(annualAccount.id), 50);
    const originalEnv = process.env.APP_ENV;
    process.env.APP_ENV = "prod";
    try { assert.equal((await postAs(actor.id, { ...annual, currency: "BYN" })).status, 404); }
    finally {
      if (originalEnv === undefined) delete process.env.APP_ENV;
      else process.env.APP_ENV = originalEnv;
    }
    assert.equal((await prisma.billingAccount.findUniqueOrThrow({ where: { businessId: first.businessId } })).depositBalance.toFixed(2), "0.00");
  } finally {
    await prisma.adminAuditLog.deleteMany({ where: { actorId: actor.id } });
    await prisma.business.deleteMany({ where: { id: { in: businesses.map(business => business.id) } } });
    await prisma.plan.update({ where: { id: monthly.id }, data: { price: originalQuarter.price } });
    await prisma.plan.update({ where: { id: yearly.id }, data: { price: originalYearly.price } });
    await prisma.user.deleteMany({ where: { id: { in: [actor.id, ...owners.map(owner => owner.id)] } } });
    await prisma.$disconnect();
  }
});
