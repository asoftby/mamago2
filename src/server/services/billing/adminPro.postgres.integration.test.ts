import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { workAsyncStorage } from "next/dist/server/app-render/work-async-storage.external";
import { workUnitAsyncStorage } from "next/dist/server/app-render/work-unit-async-storage.external";
import prisma from "@/lib/prisma";
import { createSession } from "@/lib/auth/session";
import { SESSION_COOKIE_NAME } from "@/lib/auth/cookie";
import { POST as postPayment } from "@/app/api/admin/billing/pro-payment/route";
import { POST as postGrant } from "@/app/api/admin/billing/pro-grant/route";
import { confirmProPayment, getAdminProState, grantPro } from "./adminPro.service";
import { creditBusinessDeposit, recalculateDepositBalance } from "./billingAccount.service";
import { getBillingTransactionsSummary } from "./billingTransaction.service";
import { currentPlan, proOffers } from "./cabinet";

const origin = "https://admin.mamago.by";
const DAY = 86_400_000;

async function postAs(
  handler: typeof postPayment, path: string, userId: string | null, payload: object, overrides: Record<string, string> = {},
) {
  const token = userId ? await createSession(userId) : undefined;
  const cookies = {
    get(name: string) { return token && name === SESSION_COOKIE_NAME ? { name, value: token } : undefined; },
  };
  const headers = new Headers({
    origin, host: "admin.mamago.by", "sec-fetch-site": "same-origin", "content-type": "application/json", ...overrides,
  });
  const request = new NextRequest(`https://127.0.0.1:3000${path}`, { method: "POST", headers, body: JSON.stringify(payload) });
  return workAsyncStorage.run({ route: path, page: path, incrementalCache: {} } as never, () =>
    workUnitAsyncStorage.run({ type: "request", phase: "action", cookies, userspaceMutableCookies: cookies } as never, () => handler(request)));
}

test("administrators confirm bank payments and grant PRO outside the advertising deposit", async (t) => {
  const url = new URL(process.env.DATABASE_URL ?? "");
  assert.ok(["localhost", "127.0.0.1"].includes(url.hostname));
  assert.equal(url.pathname, "/billing_test");
  const appEnv = process.env.APP_ENV;
  const admin = await prisma.user.create({ data: { email: `${randomUUID()}@example.test`, role: "ADMIN" } });
  const owners: string[] = [];
  const businesses: string[] = [];
  async function newBusiness() {
    const owner = await prisma.user.create({ data: { email: `${randomUUID()}@example.test` } });
    owners.push(owner.id);
    const business = await prisma.business.create({ data: { ownerUserId: owner.id, name: "Synthetic PRO" } });
    businesses.push(business.id);
    return business.id;
  }
  const quarter = await prisma.plan.findUniqueOrThrow({ where: { code: "business_pro_quarter" } });
  const retired = await prisma.plan.findUniqueOrThrow({ where: { code: "business_pro" } });
  const yearly = await prisma.plan.findUniqueOrThrow({ where: { code: "business_pro_yearly" } });
  // The same code must work on DEV and PROD, not only in the test environment.
  process.env.APP_ENV = "production";
  try {
    await t.test("migrations create approved plans, offered to businesses", async () => {
      assert.deepEqual([quarter.price.toFixed(2), quarter.interval], ["190.00", "MONTH"]);
      assert.deepEqual([yearly.price.toFixed(2), yearly.interval], ["590.00", "YEAR"]);
      assert.equal(retired.isVisible, false);
      for (const plan of [quarter, yearly]) {
        assert.deepEqual([plan.isActive, plan.isVisible, plan.hasPriorityBoost], [true, true, false]);
      }
      assert.deepEqual((await proOffers()).map(offer => offer.code), ["business_pro_yearly", "business_pro_quarter"]);
    });

    await t.test("a confirmed payment closes the sales deal as paid, once", async () => {
      const businessId = await newBusiness();
      const deal = await prisma.workItem.create({
        data: { title: "Synthetic deal", kind: "SALES", salesStage: "PAYMENT_PENDING", businessId, createdById: admin.id, assigneeId: admin.id },
      });
      const payment = { businessId, planId: quarter.id, amount: "190.00", documentNumber: "501", documentDate: "2026-12-01" };
      await confirmProPayment(payment, admin.id);
      await confirmProPayment(payment, admin.id);
      const paid = await prisma.workItem.findUniqueOrThrow({ where: { id: deal.id }, include: { activities: true } });
      assert.deepEqual([paid.salesStage, paid.status, paid.activities.length], ["WON", "DONE", 1]);
      await prisma.workItem.delete({ where: { id: deal.id } });
    });

    await t.test("routes reject anonymous, non-admin, cross-site and malformed requests", async () => {
      const businessId = await newBusiness();
      const payment = { businessId, planId: quarter.id, amount: "190.00", documentNumber: "17", documentDate: "2026-12-01" };
      const grant = { businessId, requestId: randomUUID(), days: 5, reason: "Synthetic" };
      for (const [handler, path, body] of [
        [postPayment, "/api/admin/billing/pro-payment", payment], [postGrant, "/api/admin/billing/pro-grant", grant],
      ] as const) {
        assert.equal((await postAs(handler, path, null, body)).status, 403);
        assert.equal((await postAs(handler, path, owners[0], body)).status, 403);
        assert.equal((await postAs(handler, path, admin.id, body, { origin: "https://other.invalid" })).status, 403);
        assert.equal((await postAs(handler, path, admin.id, body, { "content-type": "text/plain" })).status, 415);
        assert.equal((await postAs(handler, path, admin.id, { ...body, extra: true })).status, 400);
      }
      for (const bad of [
        { amount: "0" }, { amount: "59.001" }, { documentNumber: " " }, { documentDate: "2026-02-30" }, { documentDate: "2999-01-01" },
      ]) assert.equal((await postAs(postPayment, "/pro-payment", admin.id, { ...payment, ...bad })).status, 400);
      for (const bad of [{ days: 0 }, { days: 366 }, { days: 1.5 }, { reason: " " }]) {
        assert.equal((await postAs(postGrant, "/pro-grant", admin.id, { ...grant, ...bad })).status, 400);
      }
      assert.equal((await postAs(postPayment, "/pro-payment", admin.id, { ...payment, amount: "189.99" })).status, 409);
      assert.equal((await postAs(postPayment, "/pro-payment", admin.id, { ...payment, businessId: "missing" })).status, 404);
      await assert.rejects(confirmProPayment(payment, owners[0]), /NOT_FOUND/);
      await assert.rejects(grantPro(grant, owners[0]), /NOT_FOUND/);
      // A refused request leaves nothing behind.
      assert.equal(await prisma.billingAccount.count({ where: { businessId } }), 0);
      const accepted = await postAs(postPayment, "/pro-payment", admin.id, payment);
      assert.equal(accepted.status, 200);
      assert.equal((await accepted.json()).replay, false);
    });

    await t.test("one bank document pays once, and paid time is never lost", async () => {
      const businessId = await newBusiness();
      const start = new Date("2027-01-15T10:00:00Z");
      const payment = { businessId, planId: quarter.id, amount: "190", documentNumber: "ab 12", documentDate: "2027-01-14" };
      const results = await Promise.all([1, 2, 3].map(() => confirmProPayment(payment, admin.id, start)));
      assert.equal(results.filter(result => !result.replay).length, 1);
      assert.equal(new Set(results.map(result => result.paidUntil)).size, 1);
      assert.equal(results[0].paidUntil, "2027-04-15T10:00:00.000Z");
      // Spacing and case do not turn one document into two.
      assert.equal((await confirmProPayment({ ...payment, documentNumber: " AB  12 " }, admin.id, start)).replay, true);
      await assert.rejects(confirmProPayment({ ...payment, planId: yearly.id, amount: "590.00" }, admin.id, start), /CONFLICT/);

      const account = await prisma.billingAccount.findUniqueOrThrow({ where: { businessId } });
      await creditBusinessDeposit({ accountId: account.id, amount: "17.50", description: "Synthetic advertising advance" });

      // Two different payments at once are both honoured.
      const later = new Date("2027-01-20T10:00:00Z");
      await Promise.all(["13", "14"].map(documentNumber =>
        confirmProPayment({ ...payment, documentNumber }, admin.id, later)));
      const subscription = await prisma.subscription.findFirstOrThrow({ where: { billingAccountId: account.id } });
      assert.equal(subscription.currentPeriodEnd.toISOString(), "2027-10-15T10:00:00.000Z");

      // Moving to the annual plan adds a year after the paid months.
      const annual = await confirmProPayment(
        { ...payment, planId: yearly.id, amount: "590.00", documentNumber: "15" }, admin.id, later);
      assert.equal(annual.subscriptionId, subscription.id);
      assert.equal(annual.paidUntil, "2028-10-15T10:00:00.000Z");
      assert.equal((await prisma.subscription.findUniqueOrThrow({ where: { id: subscription.id } })).planId, yearly.id);

      const entries = await prisma.billingTransaction.findMany({
        where: { billingAccountId: account.id, type: { notIn: ["DEPOSIT_TOPUP", "BONUS_CREDIT"] } }, orderBy: { createdAt: "asc" },
      });
      assert.deepEqual(entries.map(entry => entry.type),
        ["SUBSCRIPTION_CHARGE", "SUBSCRIPTION_RENEWAL", "SUBSCRIPTION_RENEWAL", "SUBSCRIPTION_RENEWAL"]);
      assert.ok(entries.every(entry => !entry.affectsAdvertisingDeposit));
      assert.equal(entries[0].description, "Оплата mamaGo PRO, платёж № AB 12 от 14.01.2027");
      assert.equal(await recalculateDepositBalance(account.id), 67.5);
      const summary = await getBillingTransactionsSummary({ businessId });
      assert.deepEqual([summary.totalTopups, summary.totalCharges, summary.netChange, summary.transactionsCount], [17.5, 0, 67.5, 6]);
      assert.equal(await prisma.adminAuditLog.count({
        where: { action: "PRO_PAYMENT_CONFIRMED", entityId: { in: entries.map(entry => entry.id) } },
      }), 4);

      // After expiry a new payment starts from its confirmation, not from the old end.
      const late = await confirmProPayment({ ...payment, documentNumber: "16" }, admin.id, new Date("2028-11-01T10:00:00Z"));
      assert.notEqual(late.subscriptionId, subscription.id);
      assert.equal(late.paidUntil, "2029-02-01T10:00:00.000Z");
    });

    await t.test("another business may pay with the same document number", async () => {
      const [first, second] = [await newBusiness(), await newBusiness()];
      const now = new Date("2027-01-15T10:00:00Z");
      const results = await Promise.all([first, second].map(businessId => confirmProPayment(
        { businessId, planId: quarter.id, amount: "190.00", documentNumber: "1", documentDate: "2027-01-15" }, admin.id, now)));
      assert.ok(results.every(result => !result.replay));
      assert.notEqual(results[0].transactionId, results[1].transactionId);
    });

    await t.test("free access is audited, extends any period and keeps its time after payment", async () => {
      const businessId = await newBusiness();
      const now = new Date("2027-01-15T10:00:00Z");
      const grant = { businessId, requestId: randomUUID(), days: 10, reason: "Synthetic trial" };
      const results = await Promise.all([grantPro(grant, admin.id, now), grantPro(grant, admin.id, now)]);
      assert.equal(results.filter(result => result.replay).length, 1);
      assert.equal(results[0].until, new Date(now.getTime() + 10 * DAY).toISOString());
      await assert.rejects(grantPro({ ...grant, days: 11 }, admin.id, now), /CONFLICT/);
      const account = await prisma.billingAccount.findUniqueOrThrow({ where: { businessId } });
      assert.equal(await prisma.billingTransaction.count({ where: { billingAccountId: account.id } }), 0);
      assert.deepEqual((await getAdminProState(businessId, now)).term, { trial: true, until: results[0].until });
      assert.match((await currentPlan(businessId, now)).validity ?? "", /^Пробный доступ/);

      const extended = await grantPro({ ...grant, requestId: randomUUID(), days: 5 }, admin.id, now);
      assert.equal(extended.until, new Date(now.getTime() + 15 * DAY).toISOString());

      const paid = await confirmProPayment(
        { businessId, planId: quarter.id, amount: "190.00", documentNumber: "9", documentDate: "2027-01-15" }, admin.id, now);
      assert.equal(paid.subscriptionId, extended.subscriptionId);
      assert.equal(paid.paidUntil, "2027-04-30T10:00:00.000Z");
      const paidMore = await grantPro({ ...grant, requestId: randomUUID(), days: 1 }, admin.id, now);
      assert.equal(paidMore.until, "2027-05-01T10:00:00.000Z");
      assert.deepEqual((await getAdminProState(businessId, now)).term, { trial: false, until: paidMore.until });
      assert.equal(await prisma.billingTransaction.count({ where: { billingAccountId: account.id } }), 1);
      const audits = await prisma.adminAuditLog.findMany({
        where: { entityType: "PRO_GRANT", actorId: admin.id }, select: { action: true, reason: true },
      });
      assert.deepEqual(audits.map(row => row.action).sort(), ["PRO_EXTENDED", "PRO_EXTENDED", "PRO_GRANTED"]);
      assert.ok(audits.every(row => row.reason === grant.reason));
    });
  } finally {
    if (appEnv === undefined) delete process.env.APP_ENV;
    else process.env.APP_ENV = appEnv;
    await prisma.adminAuditLog.deleteMany({ where: { actorId: admin.id } });
    await prisma.business.deleteMany({ where: { id: { in: businesses } } });
    await prisma.user.deleteMany({ where: { id: { in: [admin.id, ...owners] } } });
    await prisma.$disconnect();
  }
});
