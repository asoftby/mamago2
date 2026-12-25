import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import prisma from "@/lib/prisma";
import { grantAdminProTrial } from "./adminProTrial.service";
import { confirmTestProPayment } from "./testProConfirmation.service";

test("admin PRO trial is serialized, audited and free; paid periods are protected", async () => {
  const url = new URL(process.env.DATABASE_URL ?? "");
  assert.equal(process.env.APP_ENV, "test");
  assert.equal(process.env.NODE_ENV, "test");
  assert.ok(["localhost", "127.0.0.1"].includes(url.hostname));
  assert.equal(url.pathname, "/billing_test");
  const actor = await prisma.user.create({ data: { email: `${randomUUID()}@example.test`, role: "ADMIN" } });
  const owner = await prisma.user.create({ data: { email: `${randomUUID()}@example.test` } });
  const business = await prisma.business.create({ data: { ownerUserId: owner.id, name: "Synthetic trial" } });
  const plan = await prisma.plan.create({ data: { code: "business_pro", name: "PRO", price: "59.00", interval: "MONTH" } });
  try {
    const request = { businessId: business.id, requestId: randomUUID(), days: 30, reason: "Synthetic grant" };
    await assert.rejects(grantAdminProTrial(request, owner.id), /FORBIDDEN/);
    await assert.rejects(grantAdminProTrial({ ...request, days: 0 }, actor.id), /INVALID/);
    await assert.rejects(grantAdminProTrial({ ...request, reason: " " }, actor.id), /INVALID/);
    assert.equal(await prisma.billingAccount.count({ where: { businessId: business.id } }), 0);
    const results = await Promise.all([grantAdminProTrial(request, actor.id), grantAdminProTrial(request, actor.id)]);
    assert.equal(results.filter(result => result.replay).length, 1);
    assert.equal(results[0].subscriptionId, results[1].subscriptionId);
    const account = await prisma.billingAccount.findUniqueOrThrow({ where: { businessId: business.id } });
    const trial = await prisma.subscription.findUniqueOrThrow({ where: { id: results[0].subscriptionId } });
    assert.equal(trial.status, "TRIALING");
    assert.equal(trial.autoRenew, false);
    assert.equal(trial.trialEnd?.toISOString(), results[0].trialUntil);
    assert.equal(trial.currentPeriodEnd.getTime() - trial.currentPeriodStart.getTime(), 30 * 86_400_000);
    assert.equal(account.depositBalance.toFixed(2), "0.00");
    assert.equal(await prisma.billingTransaction.count({ where: { billingAccountId: account.id } }), 0);
    assert.equal(await prisma.adminAuditLog.count({ where: { entityId: trial.id, action: "PRO_TRIAL_GRANTED" } }), 1);
    await assert.rejects(grantAdminProTrial({ ...request, days: 31 }, actor.id), /CONFLICT/);
    await assert.rejects(grantAdminProTrial({ ...request, requestId: randomUUID() }, actor.id), /CONFLICT/);
    const past = new Date(Date.now() - 1000);
    await prisma.subscription.update({ where: { id: trial.id }, data: { currentPeriodEnd: past, trialEnd: past, currentPeriodStart: new Date(past.getTime() - 30 * 86_400_000), trialStart: new Date(past.getTime() - 30 * 86_400_000) } });
    const paid = await confirmTestProPayment({ businessId: business.id, planId: plan.id, amount: "59.00", paymentReference: `qa_${randomUUID().replaceAll("-", "")}` }, actor.id);
    await assert.rejects(grantAdminProTrial({ ...request, requestId: randomUUID() }, actor.id), /CONFLICT/);
    assert.equal((await prisma.subscription.findUniqueOrThrow({ where: { id: paid.subscriptionId } })).currentPeriodEnd.toISOString(), paid.paidUntil);
    assert.equal((await prisma.billingAccount.findUniqueOrThrow({ where: { id: account.id } })).depositBalance.toFixed(2), "0.00");
  } finally {
    await prisma.adminAuditLog.deleteMany({ where: { actorId: actor.id } });
    await prisma.business.delete({ where: { id: business.id } });
    await prisma.plan.delete({ where: { id: plan.id } });
    await prisma.user.deleteMany({ where: { id: { in: [actor.id, owner.id] } } });
    await prisma.$disconnect();
  }
});
