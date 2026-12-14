import { monthlyAdvertisingCharges } from "./billingBalance.service";
import prisma from "@/lib/prisma";

/** Read only the value used by the shell after its business access check. */
export async function getBusinessAdvertisingBalance(businessId: string): Promise<number | null> {
  const account = await prisma.billingAccount.findUnique({
    where: { businessId },
    select: { depositBalance: true },
  });
  return account?.depositBalance.toNumber() ?? null;
}

/**
 * Get comprehensive billing summary for a specific business
 */
export async function getBusinessBillingSummary(businessId: string, now = new Date()) {
  const account = await prisma.billingAccount.findUnique({
    where: { businessId },
    include: {
      business: {
        include: {
          owner: {
            select: {
              id: true,
              email: true,
            },
          },
        },
      },
      subscriptions: {
        where: {
          status: {
            in: ["ACTIVE", "PAST_DUE", "TRIALING"],
          },
        },
        include: {
          plan: true,
        },
        orderBy: {
          createdAt: "desc",
        },
        take: 1,
      },
      paymentMethods: {
        where: {
          isActive: true,
        },
        orderBy: [
          { isDefault: "desc" },
          { createdAt: "desc" },
        ],
      },
    },
  });

  if (!account) {
    return null;
  }

  const { _sum } = await prisma.billingTransaction.aggregate({
    where: monthlyAdvertisingCharges(account.id, now),
    _sum: { amount: true },
  });
  const monthSpent = _sum.amount?.abs().toNumber() ?? 0;

  return {
    account,
    currentSubscription: account.subscriptions[0] || null,
    defaultPaymentMethod: account.paymentMethods[0] || null,
    monthSpent,
  };
}

/**
 * Get recent transactions for a business
 */
export async function getBusinessRecentTransactions(businessId: string, limit = 10) {
  const account = await prisma.billingAccount.findUnique({
    where: { businessId },
    select: { id: true },
  });

  if (!account) {
    return [];
  }

  return prisma.billingTransaction.findMany({
    where: {
      billingAccountId: account.id,
    },
    include: {
      paymentMethod: true,
      subscription: {
        include: {
          plan: true,
        },
      },
    },
    orderBy: {
      occurredAt: "desc",
    },
    take: limit,
  });
}

/**
 * Get business subscription details
 */
export async function getBusinessSubscription(businessId: string) {
  const account = await prisma.billingAccount.findUnique({
    where: { businessId },
    select: { id: true },
  });

  if (!account) {
    return null;
  }

  return prisma.subscription.findFirst({
    where: {
      billingAccountId: account.id,
      status: {
        in: ["ACTIVE", "PAST_DUE", "TRIALING", "CANCELED"],
      },
    },
    include: {
      plan: true,
    },
    orderBy: {
      createdAt: "desc",
    },
  });
}

/**
 * Get business payment methods
 */
export async function getBusinessPaymentMethods(businessId: string) {
  const account = await prisma.billingAccount.findUnique({
    where: { businessId },
    select: { id: true },
  });

  if (!account) {
    return [];
  }

  return prisma.paymentMethod.findMany({
    where: {
      billingAccountId: account.id,
      isActive: true,
    },
    orderBy: [
      { isDefault: "desc" },
      { createdAt: "desc" },
    ],
  });
}
