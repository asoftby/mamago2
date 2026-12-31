import "server-only";

import { Prisma, type PlanInterval } from "@prisma/client";
import { getLocalDateKey, localWallClockToUtc } from "@/lib/date/localDateKey";
import { BILLING_CURRENCY } from "@/lib/billing/money";
import { formatHHMM } from "@/lib/formatters/date";
import { planMonths, PRO_PLAN_CODES, proTerm } from "@/lib/billing/proTerms";

type Tx = Prisma.TransactionClient;

/** Serializes every PRO period change of one business. The lock is compatible with FK key-share locks. */
export async function lockBusinessForAdmin(tx: Tx, businessId: string, actorId: string): Promise<boolean> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM "Business"
    WHERE id = ${businessId} AND "operationalStatus" = 'ACTIVE'
      AND EXISTS (SELECT 1 FROM "User" WHERE id = ${actorId} AND role = 'ADMIN' AND status = 'ACTIVE' AND "deletedAt" IS NULL)
    FOR NO KEY UPDATE
  `;
  return rows.length > 0;
}

export function endOfPaidPeriod(start: Date, monthOffset: number): Date {
  const [year, month, day] = getLocalDateKey(start).split("-").map(Number);
  const target = new Date(Date.UTC(year, month - 1 + monthOffset, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  const atMinute = localWallClockToUtc(target.toISOString().slice(0, 10), formatHHMM(start));
  return new Date(atMinute.getTime() + start.getUTCSeconds() * 1_000 + start.getUTCMilliseconds());
}

export function findActiveProTerm(tx: Pick<Tx, "subscription">, billingAccountId: string, now: Date) {
  return tx.subscription.findFirst({
    where: {
      billingAccountId, status: { in: ["ACTIVE", "TRIALING"] },
      currentPeriodStart: { lte: now }, currentPeriodEnd: { gt: now },
      plan: { code: { in: PRO_PLAN_CODES } },
    },
    orderBy: [{ currentPeriodEnd: "desc" }, { id: "asc" }],
    select: { id: true, planId: true, currentPeriodEnd: true, status: true },
  });
}

type SettledPayment = {
  transactionId: string;
  billingAccountId: string;
  plan: { id: string; code: string; interval: PlanInterval };
  amount: Prisma.Decimal;
  active: { id: string; currentPeriodEnd: Date } | null;
  now: Date;
  description: string;
  metadata: Prisma.InputJsonObject;
};

/**
 * The only writer of a paid PRO period: a confirmed payment, whatever its channel, ends here.
 * The caller holds the business lock and has already ruled out a replay of the same payment.
 * Time that is still left, paid or free, is kept: the new period starts when it ends.
 */
export async function settleProPayment(tx: Tx, input: SettledPayment) {
  const { active, plan, amount, now } = input;
  const paidFrom = active?.currentPeriodEnd ?? now;
  const paidUntil = endOfPaidPeriod(paidFrom, planMonths(plan.code, plan.interval));
  const subscription = active
    ? await tx.subscription.update({
        where: { id: active.id },
        data: { planId: plan.id, status: "ACTIVE", currentPeriodEnd: paidUntil, autoRenew: false },
        select: { id: true },
      })
    : await tx.subscription.create({
        data: {
          billingAccountId: input.billingAccountId, planId: plan.id,
          currentPeriodStart: paidFrom, currentPeriodEnd: paidUntil, autoRenew: false,
        },
        select: { id: true },
      });
  await tx.billingTransaction.create({
    data: {
      id: input.transactionId, billingAccountId: input.billingAccountId, subscriptionId: subscription.id,
      type: active ? "SUBSCRIPTION_RENEWAL" : "SUBSCRIPTION_CHARGE", status: "SUCCEEDED",
      // PRO is paid access, never a part of the advertising balance.
      amount: amount.negated(), currency: BILLING_CURRENCY, affectsAdvertisingDeposit: false, occurredAt: now,
      description: input.description, referenceType: "SUBSCRIPTION", referenceId: subscription.id,
      metadata: {
        ...input.metadata, planId: plan.id, planCode: plan.code, interval: plan.interval, amount: amount.toFixed(2),
        paidFrom: paidFrom.toISOString(), paidUntil: paidUntil.toISOString(),
      },
    },
    select: { id: true },
  });
  const adBonus = proTerm(plan.code)?.adBonus;
  if (adBonus) {
    // A gift to spend on promotion: added to the advertising balance with its own ledger entry.
    await tx.billingTransaction.create({
      data: {
        id: "bonus_" + input.transactionId, billingAccountId: input.billingAccountId,
        parentTransactionId: input.transactionId, subscriptionId: subscription.id,
        type: "BONUS_CREDIT", status: "SUCCEEDED", amount: new Prisma.Decimal(adBonus),
        currency: BILLING_CURRENCY, affectsAdvertisingDeposit: true, occurredAt: now,
        referenceType: "SUBSCRIPTION", referenceId: subscription.id,
        description: "Бонус на продвижение за год mamaGo PRO",
        metadata: { ...input.metadata, source: "ANNUAL_PRO_AD_BONUS" },
      },
      select: { id: true },
    });
    await tx.billingAccount.update({
      where: { id: input.billingAccountId }, data: { depositBalance: { increment: new Prisma.Decimal(adBonus) } },
      select: { id: true },
    });
  }
  return { subscriptionId: subscription.id, paidFrom, paidUntil };
}
