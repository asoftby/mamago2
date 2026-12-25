import "server-only";
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { getLocalDateKey, localWallClockToUtc } from "@/lib/date/localDateKey";

export function monthlyAdvertisingCharges(billingAccountId: string, now: Date) {
  const startOfMonth = localWallClockToUtc(`${getLocalDateKey(now).slice(0, 7)}-01`, "00:00");
  return {
    billingAccountId, affectsAdvertisingDeposit: true, status: "SUCCEEDED",
    occurredAt: { gte: startOfMonth, lte: now }, amount: { lt: 0 },
  } satisfies Prisma.BillingTransactionWhereInput;
}

export async function getAdvertisingBalancePageData(businessId: string, now = new Date()) {
  const account = await prisma.billingAccount.findUnique({
    where: { businessId },
    select: { id: true, depositBalance: true, lowBalanceThreshold: true, status: true },
  });
  if (!account) return null;

  const advertising = { billingAccountId: account.id, affectsAdvertisingDeposit: true };
  const latestFirst = [{ occurredAt: "desc" }, { id: "desc" }] satisfies Prisma.BillingTransactionOrderByWithRelationInput[];

  const [recentTransactions, monthTransactions, lastTopUp] = await Promise.all([
    prisma.billingTransaction.findMany({
      where: { ...advertising, occurredAt: { lte: now } },
      select: { id: true, type: true, status: true, amount: true, description: true, occurredAt: true },
      orderBy: latestFirst,
      take: 5,
    }),
    prisma.billingTransaction.findMany({
      where: monthlyAdvertisingCharges(account.id, now),
      select: { type: true, amount: true, occurredAt: true },
      orderBy: latestFirst,
    }),
    prisma.billingTransaction.findFirst({
      where: { ...advertising, occurredAt: { lte: now }, type: "DEPOSIT_TOPUP", status: "SUCCEEDED" },
      select: { amount: true, occurredAt: true },
      orderBy: latestFirst,
    }),
  ]);

  const monthSpent = monthTransactions.reduce(
    (sum, tx) => sum.minus(tx.amount),
    new Prisma.Decimal(0),
  ).toNumber();
  const chargesCount = monthTransactions.length;
  const averageCharge = chargesCount > 0 ? monthSpent / chargesCount : 0;
  const lastCharge = monthTransactions[0] ?? null;
  const leadsCount = monthTransactions.filter((tx) => tx.type === "LEAD_CHARGE").length;

  return {
    account,
    recentTransactions,
    lastTopUp,
    stats: {
      monthSpent,
      chargesCount,
      averageCharge,
      leadsCount,
      lastChargeDate: lastCharge?.occurredAt ?? null,
      lastChargeAmount: lastCharge ? Math.abs(lastCharge.amount.toNumber()) : null,
    },
  };
}
