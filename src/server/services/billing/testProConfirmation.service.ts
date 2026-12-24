import "server-only";

import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { BILLING_CURRENCY, normalizeFinancialAmount } from "@/lib/billing/money";
import { logAdminAudit } from "@/server/services/adminAuditLog.service";
import { PRO_PRICING_CODES } from "./adminProPricing.service";
import { ensureBillingAccountForBusiness } from "./billingAccount.service";
import { findActiveProTerm, lockBusinessForAdmin, settleProPayment } from "./proPeriod";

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
      if (!(await lockBusinessForAdmin(tx, input.businessId, actorId))) throw new TestProConfirmationError("NOT_FOUND");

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
        where: { id: input.planId, code: { in: [...PRO_PRICING_CODES] }, isActive: true, currency: BILLING_CURRENCY },
        select: { id: true, code: true, interval: true, price: true },
      });
      if (!plan || !plan.price.equals(amount)) throw new TestProConfirmationError("INVALID_PAYMENT");

      const account = await ensureBillingAccountForBusiness(input.businessId, tx);
      if (account.currency !== BILLING_CURRENCY || account.status === "CLOSED") throw new TestProConfirmationError("CONFLICT");
      const active = await findActiveProTerm(tx, account.id, now);
      // Keep the paid entitlement intact; replacing active plan terms is a separate operation.
      if (active && (active.status === "TRIALING" || active.planId !== plan.id)) throw new TestProConfirmationError("CONFLICT");
      const { subscriptionId, paidFrom, paidUntil } = await settleProPayment(tx, {
        transactionId, billingAccountId: account.id, plan, amount, active, now,
        description: "Тестовое подтверждение оплаты mamaGo PRO", metadata: { synthetic: true },
      });
      // A bonus is neither cash nor a discount on the paid subscription.
      // Insert in the payment transaction, after replay detection under the business lock.
      if (plan.interval === "YEAR" && plan.code === "business_pro_yearly") {
        await tx.billingTransaction.create({
          data: {
            id: "bonus_" + transactionId, billingAccountId: account.id, parentTransactionId: transactionId,
            subscriptionId, type: "BONUS_CREDIT", status: "SUCCEEDED",
            amount: new Prisma.Decimal("50.00"), currency: BILLING_CURRENCY, affectsAdvertisingDeposit: false,
            occurredAt: now, referenceType: "SUBSCRIPTION", referenceId: subscriptionId,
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
        metadata: { businessId: input.businessId, subscriptionId, synthetic: true },
      }, tx);
      return { transactionId, subscriptionId, paidUntil: paidUntil.toISOString(), replay: false };
    });
  } catch (error) {
    // The global transaction ID also rejects a simultaneous reuse by another business.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new TestProConfirmationError("CONFLICT");
    }
    throw error;
  }
}
