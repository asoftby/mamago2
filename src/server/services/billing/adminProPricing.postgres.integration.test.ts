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
import { creditBusinessDeposit } from "./billingAccount.service";
import { updatePlan } from "./billingPlans.service";
import { confirmTestProPayment } from "./testProConfirmation.service";

const path = "/api/admin/billing/pro-pricing";
const origin = "https://admin.mamago.by";
const reference = () => `qa_${randomUUID().replaceAll("-", "")}`;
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

test("PRO price editor authorizes, serializes and audits both tariff periods without changing paid terms or advertising deposit", async (t) => {
  const url = new URL(process.env.DATABASE_URL ?? "");
  assert.equal(process.env.APP_ENV, "test");
  assert.ok(["localhost", "127.0.0.1"].includes(url.hostname));
  assert.equal(url.pathname, "/billing_test");
  const fixtures = [
    { code: "business_pro_quarter", interval: "MONTH", price: "199.00", competing: ["209.00", "215.00"], next: "219.00", until: "2027-04-15T10:00:00.000Z", renewedUntil: "2027-07-15T10:00:00.000Z", paidBalance: "17.50", renewedBalance: "17.50" },
    { code: "business_pro_yearly", interval: "YEAR", price: "590.00", competing: ["640.00", "650.00"], next: "660.00", until: "2028-01-15T10:00:00.000Z", renewedUntil: "2029-01-15T10:00:00.000Z", paidBalance: "67.50", renewedBalance: "117.50" },
  ] as const;
  try {
    for (const fixture of fixtures) {
      await t.test(fixture.code, async () => {
        const actor = await prisma.user.create({ data: { email: `${randomUUID()}@example.test`, role: "ADMIN" } });
        const owner = await prisma.user.create({ data: { email: `${randomUUID()}@example.test` } });
        const business = await prisma.business.create({ data: { ownerUserId: owner.id, name: "Synthetic F1 business" } });
        const plan = await prisma.plan.findUniqueOrThrow({ where: { code: fixture.code } });
        assert.equal(plan.price.toFixed(2), fixture.price);
        assert.equal(plan.interval, fixture.interval);
        const other = await prisma.plan.create({ data: { code: `test_${randomUUID()}`, name: "Other", price: "10.00" } });
        try {
          const input = { planId: plan.id, expectedPrice: fixture.price, expectedUpdatedAt: plan.updatedAt.toISOString(), price: fixture.competing[0], reason: "Synthetic price change" };
          assert.equal((await postAs(null, input)).status, 403);
          assert.equal((await postAs(owner.id, input)).status, 403);
          await assert.rejects(changeProPrice(input, owner.id), /FORBIDDEN/);
          const rejectedOrigins: Record<string, string | null>[] = [
            { origin: null },
            { origin: "http://admin.mamago.by" },
            { origin: "https://127.0.0.1:3000" },
            { host: "admin.mamago.by@attacker.example" },
            { host: "admin.mamago.by,attacker.example" },
            { origin: "https://attacker.example", "sec-fetch-site": "cross-site" },
            { origin: "https://business.mamago.by", "sec-fetch-site": "same-site" },
            { origin: "https://business.mamago.by", "sec-fetch-site": null },
            { origin, "sec-fetch-site": "cross-site" },
            { origin: "https://attacker.example", "x-forwarded-host": "attacker.example", "sec-fetch-site": "same-origin" },
          ];
          for (const headers of rejectedOrigins) {
            assert.equal((await postAs(actor.id, input, headers)).status, 403);
          }
          for (const contentType of [null, "text/plain", "application/x-www-form-urlencoded", "multipart/form-data"]) {
            assert.equal((await postAs(actor.id, input, { "content-type": contentType })).status, 415);
          }
          for (const price of ["0", "-1", "1.001", "1000001", "NaN", "1e2"]) {
            assert.equal((await postAs(actor.id, { ...input, price })).status, 400);
          }
          assert.equal((await postAs(actor.id, { ...input, reason: " " })).status, 400);
          assert.equal((await postAs(actor.id, { ...input, planId: other.id })).status, 404);
          await assert.rejects(updatePlan(plan.id, { price: 1 } as unknown as Parameters<typeof updatePlan>[1]), /PLAN_PRICE_REQUIRES_AUDITED_UPDATE/);
          assert.equal((await prisma.plan.findUniqueOrThrow({ where: { id: plan.id } })).price.toFixed(2), fixture.price);
          assert.equal(await prisma.adminAuditLog.count({ where: { entityType: "PLAN", entityId: plan.id } }), 0);

          const now = new Date("2027-01-15T10:00:00Z");
          const payment = { businessId: business.id, planId: plan.id, amount: fixture.price, paymentReference: reference() };
          const paid = await confirmTestProPayment(payment, actor.id, now);
          assert.equal(paid.paidUntil, fixture.until);
          const account = await prisma.billingAccount.findUniqueOrThrow({ where: { businessId: business.id } });
          await creditBusinessDeposit({ accountId: account.id, amount: "17.50", description: "Synthetic advertising advance" });

          const results = await Promise.all([postAs(actor.id, input), postAs(actor.id, { ...input, price: fixture.competing[1] })]);
          assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
          const committed = await results.find(r => r.status === 200)!.json();
          assert.equal(committed.changed, true);
          const current = await prisma.plan.findUniqueOrThrow({ where: { id: plan.id } });
          assert.equal(committed.price, current.price.toFixed(2));
          assert.equal(committed.updatedAt, current.updatedAt.toISOString());
          const firstHistory = await prisma.adminAuditLog.findMany({ where: { entityType: "PLAN", entityId: plan.id } });
          assert.equal(firstHistory.length, 1);
          assert.equal(firstHistory[0].actorId, actor.id);
          assert.deepEqual(firstHistory[0].before, { price: fixture.price });
          assert.deepEqual(firstHistory[0].after, { price: committed.price });
          assert.equal(firstHistory[0].reason, input.reason);

          // Reuse the successful response token immediately, without reloading server props.
          const secondInput = { ...input, expectedPrice: committed.price, expectedUpdatedAt: committed.updatedAt, price: fixture.next, reason: "Second save" };
          const second = await postAs(actor.id, secondInput, { "content-type": "application/json; charset=utf-8", "sec-fetch-site": null });
          assert.equal(second.status, 200);
          const next = await second.json();
          assert.equal(next.price, fixture.next);
          assert.equal(next.changed, true);
          assert.equal((await postAs(actor.id, secondInput)).status, 409);
          const unchanged = await changeProPrice({ ...secondInput, expectedPrice: next.price, expectedUpdatedAt: next.updatedAt, price: next.price }, actor.id);
          assert.equal(unchanged.changed, false);
          const history = await prisma.adminAuditLog.findMany({ where: { entityType: "PLAN", entityId: plan.id } });
          assert.equal(history.length, 2);
          const secondAudit = history.find(entry => entry.reason === secondInput.reason);
          assert.ok(secondAudit);
          assert.deepEqual(secondAudit.before, { price: committed.price });
          assert.deepEqual(secondAudit.after, { price: fixture.next });
          assert.equal((await prisma.subscription.findUniqueOrThrow({ where: { id: paid.subscriptionId } })).currentPeriodEnd.toISOString(), paid.paidUntil);
          assert.equal((await prisma.billingAccount.findUniqueOrThrow({ where: { id: account.id } })).depositBalance.toFixed(2), fixture.paidBalance);
          assert.equal((await confirmTestProPayment(payment, actor.id, now)).paidUntil, paid.paidUntil);
          await assert.rejects(confirmTestProPayment({ ...payment, paymentReference: reference() }, actor.id, now), /INVALID_PAYMENT/);
          const renewal = await confirmTestProPayment({ ...payment, amount: fixture.next, paymentReference: reference() }, actor.id, now);
          assert.equal(renewal.subscriptionId, paid.subscriptionId);
          assert.equal(renewal.paidUntil, fixture.renewedUntil);
          const renewalEntry = await prisma.billingTransaction.findUniqueOrThrow({ where: { id: renewal.transactionId } });
          assert.equal(renewalEntry.amount.toFixed(2), "-" + fixture.next);
          assert.equal(renewalEntry.affectsAdvertisingDeposit, false);
          assert.equal((await prisma.billingAccount.findUniqueOrThrow({ where: { id: account.id } })).depositBalance.toFixed(2), fixture.renewedBalance);
        } finally {
          await prisma.adminAuditLog.deleteMany({ where: { actorId: actor.id } });
          await prisma.business.delete({ where: { id: business.id } });
          await prisma.plan.delete({ where: { id: other.id } });
          await prisma.plan.update({ where: { id: plan.id }, data: { price: fixture.price } });
          await prisma.user.deleteMany({ where: { id: { in: [actor.id, owner.id] } } });
        }
      });
    }
  } finally {
    await prisma.$disconnect();
  }
});
