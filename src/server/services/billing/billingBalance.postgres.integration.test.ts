import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { getBusinessAdvertisingBalance, getBusinessBillingSummary } from "./billingBusiness.service";
import { getAdvertisingBalancePageData } from "./billingBalance.service";
import { getLocalDateKey, localWallClockToUtc } from "@/lib/date/localDateKey";
import prisma from "@/lib/prisma";

test("advertising balance distinguishes an unopened account and excludes PRO from spend and recent entries", async () => {
  const owner = await prisma.user.create({ data: { email: `${randomUUID()}@example.test` } });
  const business = await prisma.business.create({ data: {
    ownerUserId: owner.id, name: "Synthetic advertising balance",
    members: { create: { userId: owner.id, role: "OWNER" } },
  } });
  try {
    assert.equal(await getAdvertisingBalancePageData(business.id), null);
    assert.equal(await getBusinessAdvertisingBalance(business.id), null);

    const account = await prisma.billingAccount.create({ data: { businessId: business.id, depositBalance: "0.00" } });
    const empty = await getAdvertisingBalancePageData(business.id);
    assert.equal(empty?.account.depositBalance.toNumber(), 0);
    assert.equal(await getBusinessAdvertisingBalance(business.id), 0);

    const now = new Date("2026-11-30T21:15:00.000Z"); // December in Minsk, November in UTC
    const monthStart = localWallClockToUtc(`${getLocalDateKey(now).slice(0, 7)}-01`, "00:00");
    const previous = new Date(monthStart.getTime() - 1);
    const future = new Date(now.getTime() + 60_000);
    const common = { billingAccountId: account.id, status: "SUCCEEDED" as const, occurredAt: now };
    await prisma.billingTransaction.createMany({ data: [
      { ...common, type: "DEPOSIT_TOPUP", amount: "20.00", description: "Synthetic advance" },
      { ...common, type: "PROMOTION_CHARGE", amount: "-5.00", description: "Synthetic paid promotion" },
      { ...common, type: "SUBSCRIPTION_CHARGE", amount: "-59.00", description: "Synthetic PRO", affectsAdvertisingDeposit: false },
      { ...common, type: "LEAD_CHARGE", amount: "-7.00", description: "Synthetic rejected charge", status: "FAILED" },
      { ...common, type: "PROMOTION_CHARGE", amount: "-4.00", description: "Synthetic previous month", occurredAt: previous },
      { ...common, type: "PROMOTION_CHARGE", amount: "-11.00", description: "Synthetic future entry", occurredAt: future },
    ] });
    await prisma.billingAccount.update({ where: { id: account.id }, data: { depositBalance: "15.00" } });

    const page = await getAdvertisingBalancePageData(business.id, now);
    assert.ok(page);
    const { account: loadedAccount, stats, recentTransactions, lastTopUp } = page;
    assert.equal(loadedAccount.depositBalance.toNumber(), 15);
    assert.equal(await getBusinessAdvertisingBalance(business.id), 15);
    assert.equal(lastTopUp?.amount.toNumber(), 20);
    assert.equal(stats.monthSpent, 5);
    assert.equal(stats.chargesCount, 1);
    assert.equal(stats.leadsCount, 0);
    assert.equal(stats.lastChargeAmount, 5);
    assert.equal(stats.lastChargeDate?.toISOString(), now.toISOString());
    const descriptions = recentTransactions.map((item: { description: string }) => item.description);
    assert.ok(descriptions.includes("Synthetic paid promotion"));
    assert.ok(!descriptions.includes("Synthetic PRO"));
    assert.ok(!descriptions.includes("Synthetic future entry"));
    await prisma.billingTransaction.createMany({ data: [
      { ...common, type: "LEAD_CHARGE", amount: "-0.10", occurredAt: monthStart, description: "At Minsk midnight" },
      { ...common, type: "LEAD_CHARGE", amount: "-0.20", description: "At cutoff" },
    ] });
    const summary = await getBusinessBillingSummary(business.id, now);
    assert.equal(summary?.monthSpent, 5.30);
    assert.equal(await getBusinessAdvertisingBalance(business.id), summary?.account.depositBalance.toNumber());
    assert.equal(summary?.monthSpent, (await getAdvertisingBalancePageData(business.id, now))?.stats.monthSpent);
  } finally {
    await prisma.business.delete({ where: { id: business.id } });
    await prisma.user.delete({ where: { id: owner.id } });
    await prisma.$disconnect();
  }
});
