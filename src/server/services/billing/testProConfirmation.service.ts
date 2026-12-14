import "server-only";

import { createHash } from "node:crypto";
import { Prisma, type PlanInterval } from "@prisma/client";
import prisma from "@/lib/prisma";
import { BILLING_CURRENCY, normalizeFinancialAmount } from "@/lib/billing/money";
import { getLocalDateKey, localWallClockToUtc } from "@/lib/date/localDateKey";
import { formatHHMM } from "@/lib/formatters/date";
import { logAdminAudit } from "@/server/services/adminAuditLog.service";
import { ensureBillingAccountForBusiness } from "./billingAccount.service";

const PRO_PLAN_CODES = ["business_pro", "business_pro_yearly"];
const TEST_REFERENCE = /^qa_[A-Za-z0-9_-]{16,96}$/;

export class TestProConfirmationError extends Error {
  constructor(public readonly code: "DISABLED" | "NOT_FOUND" | "INVALID_PAYMENT" | "CONFLICT") {
    super(code);
    this.name = "TestProConfirmationError";
  }
}

export function isTestProConfirmationEnabled() {
  return process.env.APP_ENV === "test" && process.env.NODE_ENV !== "production";
}

function endOfPaidPeriod(start: Date, interval: PlanInterval): Date {
  const [year, month, day] = getLocalDateKey(start).split("-").map(Number);
  const monthOffset = interval === "YEAR" ? 12 : 1;
  const target = new Date(Date.UTC(year, month - 1 + monthOffset, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  const atMinute = localWallClockToUtc(target.toISOString().slice(0, 10), formatHHMM(start));
  return new Date(atMinute.getTime() + start.getUTCSeconds() * 1_000 + start.getUTCMilliseconds());
}

type TestProConfirmation = {
  businessId: string;
  planId: string;
  paymentReference: string;
  amount: string;
};

/** First settlement path is deliberately limited to synthetic, administrator-confirmed payments. */
export async function confirmTestProPayment(input: TestProConfirmation, actorId: string, now = new Date()) {
  if (!isTestProConfirmationEnabled()) throw new TestProConfirmationError("DISABLED");
  if (!TEST_REFERENCE.test(input.paymentReference)) throw new TestProConfirmationError("INVALID_PAYMENT");
  const amount = normalizeFinancialAmount(input.amount);
  const transactionId = `proqa_${createHash("sha256").update(input.paymentReference).digest("hex")}`;

  try {
    return await prisma.$transaction(async (tx) => {
      // Serialize start and renewal for this business. The lock is compatible with FK key-share locks.
      const businesses = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "Business"
        WHERE id = ${input.businessId} AND "operationalStatus" = 'ACTIVE'
          AND EXISTS (SELECT 1 FROM "User" WHERE id = ${actorId} AND role = 'ADMIN' AND status = 'ACTIVE' AND "deletedAt" IS NULL)
        FOR NO KEY UPDATE
      `;
      if (!businesses.length) throw new TestProConfirmationError("NOT_FOUND");

      const previous = await tx.billingTransaction.findUnique({
        where: { id: transactionId },
        select: { amount: true, affectsAdvertisingDeposit: true, metadata: true, subscriptionId: true, billingAccount: { select: { businessId: true } } },
      });
      if (previous) {
        const snapshot = previous.metadata;
        if (previous.affectsAdvertisingDeposit || previous.billingAccount.businessId !== input.businessId || !previous.amount.equals(amount.negated()) ||
          !previous.subscriptionId || !snapshot || typeof snapshot !== "object" || Array.isArray(snapshot) ||
          snapshot.synthetic !== true || snapshot.planId !== input.planId || typeof snapshot.paidUntil !== "string") {
          throw new TestProConfirmationError("CONFLICT");
        }
        return { transactionId, subscriptionId: previous.subscriptionId, paidUntil: snapshot.paidUntil, replay: true };
      }

      const plan = await tx.plan.findFirst({
        where: { id: input.planId, code: { in: PRO_PLAN_CODES }, isActive: true, currency: BILLING_CURRENCY },
        select: { id: true, code: true, interval: true, price: true },
      });
      if (!plan || !plan.price.equals(amount)) throw new TestProConfirmationError("INVALID_PAYMENT");

      const account = await ensureBillingAccountForBusiness(input.businessId, tx);
      if (account.currency !== BILLING_CURRENCY || account.status === "CLOSED") throw new TestProConfirmationError("CONFLICT");
      const active = await tx.subscription.findFirst({
        where: {
          billingAccountId: account.id, status: { in: ["ACTIVE", "TRIALING"] },
          currentPeriodStart: { lte: now }, currentPeriodEnd: { gt: now },
          plan: { code: { in: PRO_PLAN_CODES } },
        },
        orderBy: [{ currentPeriodEnd: "desc" }, { id: "asc" }],
        select: { id: true, planId: true, currentPeriodEnd: true, status: true },
      });
      // Keep the paid entitlement intact; replacing active plan terms is a separate operation.
      if (active && (active.status === "TRIALING" || active.planId !== plan.id)) throw new TestProConfirmationError("CONFLICT");
      const paidFrom = active?.currentPeriodEnd ?? now;
      const paidUntil = endOfPaidPeriod(paidFrom, plan.interval);
      const subscription = active
        ? await tx.subscription.update({
            where: { id: active.id }, data: { currentPeriodEnd: paidUntil, autoRenew: false }, select: { id: true },
          })
        : await tx.subscription.create({
            data: { billingAccountId: account.id, planId: plan.id, currentPeriodStart: paidFrom, currentPeriodEnd: paidUntil, autoRenew: false },
            select: { id: true },
          });

      await tx.billingTransaction.create({
        data: {
          id: transactionId, billingAccountId: account.id, subscriptionId: subscription.id,
          type: active ? "SUBSCRIPTION_RENEWAL" : "SUBSCRIPTION_CHARGE", status: "SUCCEEDED",
          amount: amount.negated(), currency: BILLING_CURRENCY, affectsAdvertisingDeposit: false, occurredAt: now,
          description: "Тестовое подтверждение оплаты mamaGo PRO", referenceType: "SUBSCRIPTION", referenceId: subscription.id,
          metadata: {
            synthetic: true, planId: plan.id, planCode: plan.code, interval: plan.interval, amount: amount.toFixed(2),
            paidFrom: paidFrom.toISOString(), paidUntil: paidUntil.toISOString(),
          },
        },
      });
      // A bonus is neither cash nor a discount on the paid subscription.
      // Insert in the payment transaction, after replay detection under the business lock.
      if (plan.interval === "YEAR" && plan.code === "business_pro_yearly") {
        await tx.billingTransaction.create({
          data: {
            id: "bonus_" + transactionId, billingAccountId: account.id, parentTransactionId: transactionId,
            subscriptionId: subscription.id, type: "BONUS_CREDIT", status: "SUCCEEDED",
            amount: new Prisma.Decimal("50.00"), currency: BILLING_CURRENCY, affectsAdvertisingDeposit: false,
            occurredAt: now, referenceType: "SUBSCRIPTION", referenceId: subscription.id,
            description: "Тестовый рекламный бонус за годовой mamaGo PRO",
            metadata: { synthetic: true, source: "ANNUAL_PRO_AD_BONUS" },
          },
          select: { id: true },
        });
      }
      await logAdminAudit({
        actorId, actorRole: "ADMIN", action: "TEST_PRO_PAYMENT_CONFIRMED",
        entityType: "BILLING_TRANSACTION", entityId: transactionId,
        before: { paidUntil: active?.currentPeriodEnd.toISOString() ?? null },
        after: { paidFrom: paidFrom.toISOString(), paidUntil: paidUntil.toISOString() },
        metadata: { businessId: input.businessId, subscriptionId: subscription.id, synthetic: true },
      }, tx);
      return { transactionId, subscriptionId: subscription.id, paidUntil: paidUntil.toISOString(), replay: false };
    });
  } catch (error) {
    // The global transaction ID also rejects a simultaneous reuse by another business.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new TestProConfirmationError("CONFLICT");
    }
    throw error;
  }
}
