import { Prisma } from "@prisma/client";
import { getLocalDateKey, localWallClockToUtc } from "@/lib/date/localDateKey";
import prisma from "@/lib/prisma";

type BillingOverviewTotals = {
  promotionChargesThisMonth: Prisma.Decimal;
  subscriptionChargesThisMonth: Prisma.Decimal;
  promotionChargesToday: Prisma.Decimal;
  subscriptionChargesToday: Prisma.Decimal;
  serviceChargesToday: Prisma.Decimal;
  serviceChargesThisMonth: Prisma.Decimal;
  advertisingAdvancesToday: Prisma.Decimal;
  advertisingAdvancesThisMonth: Prisma.Decimal;
};

export async function getBillingOverview(now = new Date()) {
  const dateKey = getLocalDateKey(now);
  // Event and offer Boost purchases use FEATURE_CHARGE alongside unrelated services.
  const promotion = Prisma.sql`("type" = 'PROMOTION_CHARGE' OR (
    "type" = 'FEATURE_CHARGE' AND "referenceType" IN ('EVENT', 'OFFER')
    AND EXISTS (
      SELECT 1 FROM "Boost" b
      WHERE b."billingTransactionId" = "BillingTransaction"."id"
        AND b."id" = "BillingTransaction"."referenceId" AND NOT b."isFreeDaily"
    )
  ))`;
  const todayStart = localWallClockToUtc(dateKey, "00:00");
  const monthStart = localWallClockToUtc(`${dateKey.slice(0, 7)}-01`, "00:00");

  const [
    [totals],
    successfulChargesMonth,
    failedPayments,
    activePaidBusinesses,
    lowBalanceBusinesses,
    recentTransactions,
  ] = await Promise.all([
    // Gross successful operations. Advances are cash received, separate from service charge amounts.
    prisma.$queryRaw<BillingOverviewTotals[]>`
      SELECT
        COALESCE(SUM(ABS("amount")) FILTER (WHERE ${promotion}), 0) AS "promotionChargesThisMonth",
        COALESCE(SUM(ABS("amount")) FILTER (WHERE "type" IN ('SUBSCRIPTION_CHARGE', 'SUBSCRIPTION_RENEWAL')), 0) AS "subscriptionChargesThisMonth",
        COALESCE(SUM(ABS("amount")) FILTER (WHERE ${promotion} AND "occurredAt" >= (${todayStart.toISOString()}::timestamptz AT TIME ZONE 'UTC')), 0) AS "promotionChargesToday",
        COALESCE(SUM(ABS("amount")) FILTER (WHERE "type" IN ('SUBSCRIPTION_CHARGE', 'SUBSCRIPTION_RENEWAL') AND "occurredAt" >= (${todayStart.toISOString()}::timestamptz AT TIME ZONE 'UTC')), 0) AS "subscriptionChargesToday",
        COALESCE(SUM(ABS("amount")) FILTER (WHERE "type" <> 'DEPOSIT_TOPUP'
          AND "occurredAt" >= (${todayStart.toISOString()}::timestamptz AT TIME ZONE 'UTC')), 0) AS "serviceChargesToday",
        COALESCE(SUM(ABS("amount")) FILTER (WHERE "type" <> 'DEPOSIT_TOPUP'), 0) AS "serviceChargesThisMonth",
        COALESCE(SUM("amount") FILTER (WHERE "type" = 'DEPOSIT_TOPUP'
          AND "occurredAt" >= (${todayStart.toISOString()}::timestamptz AT TIME ZONE 'UTC')), 0) AS "advertisingAdvancesToday",
        COALESCE(SUM("amount") FILTER (WHERE "type" = 'DEPOSIT_TOPUP'), 0) AS "advertisingAdvancesThisMonth"
      FROM "BillingTransaction"
      WHERE "status" = 'SUCCEEDED'
        AND "currency" = 'BYN'
        AND ("affectsAdvertisingDeposit" OR "type" IN ('SUBSCRIPTION_CHARGE', 'SUBSCRIPTION_RENEWAL'))
        AND "type" IN ('SUBSCRIPTION_CHARGE', 'SUBSCRIPTION_RENEWAL', 'LEAD_CHARGE',
                       'PROMOTION_CHARGE', 'FEATURE_CHARGE', 'DEPOSIT_TOPUP')
        AND "occurredAt" >= (${monthStart.toISOString()}::timestamptz AT TIME ZONE 'UTC')
        AND "occurredAt" <= (${now.toISOString()}::timestamptz AT TIME ZONE 'UTC')
    `,
    // Successful charges this month
    prisma.billingTransaction.count({
      where: {
        occurredAt: { gte: monthStart, lte: now },
        status: "SUCCEEDED",
        amount: { lt: 0 }, currency: "BYN",
        OR: [
          { type: { in: ["SUBSCRIPTION_CHARGE", "SUBSCRIPTION_RENEWAL"] } },
          { affectsAdvertisingDeposit: true, type: { in: ["PROMOTION_CHARGE", "LEAD_CHARGE", "FEATURE_CHARGE"] } },
        ],
      },
    }),
    // Failed payments
    prisma.billingTransaction.count({
      where: {
        status: "FAILED",
        occurredAt: { gte: monthStart, lte: now },
      },
    }),
    // Active paid businesses
    prisma.billingAccount.count({
      where: {
        status: "ACTIVE",
        subscriptions: {
          some: {
            status: "ACTIVE",
          },
        },
      },
    }),
    // Low balance businesses
    prisma.billingAccount.count({
      where: {
        status: "ACTIVE",
        depositBalance: {
          lt: 20,
        },
      },
    }),
    // Recent transactions
    prisma.billingTransaction.findMany({
      take: 10,
      orderBy: { occurredAt: "desc" },
      include: {
        billingAccount: {
          include: {
            business: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        },
      },
    }),
  ]);

  return {
    subscriptionChargesToday: totals?.subscriptionChargesToday.toNumber() ?? 0,
    promotionChargesToday: totals?.promotionChargesToday.toNumber() ?? 0,
    subscriptionChargesThisMonth: totals?.subscriptionChargesThisMonth.toNumber() ?? 0,
    promotionChargesThisMonth: totals?.promotionChargesThisMonth.toNumber() ?? 0,
    serviceChargesToday: totals?.serviceChargesToday.toNumber() ?? 0,
    serviceChargesThisMonth: totals?.serviceChargesThisMonth.toNumber() ?? 0,
    advertisingAdvancesToday: totals?.advertisingAdvancesToday.toNumber() ?? 0,
    advertisingAdvancesThisMonth: totals?.advertisingAdvancesThisMonth.toNumber() ?? 0,
    successfulChargesMonth,
    failedPayments,
    activePaidBusinesses,
    lowBalanceBusinesses,
    recentTransactions,
  };
}

export async function getBusinessesRequiringAttention() {
  const [lowBalance, pastDue, failedCharges] = await Promise.all([
    // Low balance
    prisma.billingAccount.findMany({
      where: {
        status: "ACTIVE",
        depositBalance: { lt: 20 },
      },
      include: {
        business: {
          select: {
            id: true,
            name: true,
          },
        },
      },
      take: 10,
    }),
    // Past due subscriptions
    prisma.subscription.findMany({
      where: {
        status: "PAST_DUE",
      },
      include: {
        billingAccount: {
          include: {
            business: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        },
        plan: true,
      },
      take: 10,
    }),
    // Recent failed charges
    prisma.billingTransaction.findMany({
      where: {
        status: "FAILED",
        occurredAt: {
          gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000), // Last 7 days
        },
      },
      include: {
        billingAccount: {
          include: {
            business: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        },
      },
      take: 10,
    }),
  ]);

  return {
    lowBalance,
    pastDue,
    failedCharges,
  };
}
