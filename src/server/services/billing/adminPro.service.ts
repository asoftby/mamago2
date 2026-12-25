import "server-only";

import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { BILLING_CURRENCY, normalizeFinancialAmount } from "@/lib/billing/money";
import { getLocalDateKey } from "@/lib/date/localDateKey";
import { logAdminAudit } from "@/server/services/adminAuditLog.service";
import { PRO_PRICING_CODES } from "./adminProPricing.service";
import { ensureBillingAccountForBusiness } from "./billingAccount.service";
import { findActiveProTerm, lockBusinessForAdmin, settleProPayment } from "./proPeriod";

const DAY_MS = 86_400_000;
const id = z.string().min(1).max(128);

export const proPaymentSchema = z.object({
  businessId: id,
  planId: id,
  amount: z.string().regex(/^\d{1,7}(?:\.\d{1,2})?$/),
  /** Number and date of the bank payment document, exactly as in the statement. */
  documentNumber: z.string().trim().min(1).max(40).regex(/^[\p{L}\p{N}][\p{L}\p{N}\s./_-]*$/u),
  documentDate: z.iso.date(),
  /** The invoice this transfer pays. Its price stays valid even if the plan price has changed. */
  invoiceId: id.optional(),
}).strict();

export const proGrantSchema = z.object({
  businessId: id,
  requestId: z.uuid(),
  days: z.number().int().min(1).max(365),
  reason: z.string().trim().min(1).max(500),
}).strict();

export type AdminProErrorCode =
  | "NOT_FOUND" | "INVALID_REQUEST" | "PLAN_UNAVAILABLE" | "AMOUNT_MISMATCH" | "FUTURE_DOCUMENT" | "ACCOUNT_UNAVAILABLE" | "CONFLICT"
  | "INVOICE_UNAVAILABLE" | "PERIOD_NOT_FINISHED";

export class AdminProError extends Error {
  constructor(public readonly code: AdminProErrorCode) {
    super(code);
    this.name = "AdminProError";
  }
}

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

function asObject(value: Prisma.JsonValue | null | undefined): Prisma.JsonObject {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

async function openAccount(tx: Prisma.TransactionClient, businessId: string) {
  const account = await ensureBillingAccountForBusiness(businessId, tx);
  if (account.currency !== BILLING_CURRENCY || account.status === "CLOSED") throw new AdminProError("ACCOUNT_UNAVAILABLE");
  return account;
}

/** A bank transfer checked by an administrator starts or extends PRO. */
export async function confirmProPayment(raw: z.input<typeof proPaymentSchema>, actorId: string, now = new Date()) {
  const parsed = proPaymentSchema.safeParse(raw);
  if (!parsed.success) throw new AdminProError("INVALID_REQUEST");
  const input = parsed.data;
  const amount = normalizeFinancialAmount(input.amount);
  const documentNumber = input.documentNumber.replace(/\s+/g, " ").toUpperCase();
  if (input.documentDate > getLocalDateKey(now)) throw new AdminProError("FUTURE_DOCUMENT");
  // Different payers may use the same number on the same day, so the document is unique per business.
  const transactionId = `pro_${sha256(JSON.stringify(["BANK_TRANSFER", input.businessId, documentNumber, input.documentDate]))}`;

  return prisma.$transaction(async (tx) => {
    if (!(await lockBusinessForAdmin(tx, input.businessId, actorId))) throw new AdminProError("NOT_FOUND");

    const previous = await tx.billingTransaction.findUnique({
      where: { id: transactionId }, select: { amount: true, metadata: true, subscriptionId: true },
    });
    if (previous) {
      const paid = asObject(previous.metadata);
      if (!previous.amount.equals(amount.negated()) || paid.planId !== input.planId ||
        paid.invoiceId !== input.invoiceId ||
        !previous.subscriptionId || typeof paid.paidUntil !== "string") throw new AdminProError("CONFLICT");
      return { transactionId, subscriptionId: previous.subscriptionId, paidUntil: paid.paidUntil, replay: true };
    }

    const invoice = input.invoiceId ? await tx.billingInvoice.findFirst({
      where: { id: input.invoiceId, businessId: input.businessId, planId: input.planId, status: "ISSUED" },
      select: { id: true, amount: true },
    }) : null;
    if (input.invoiceId && !invoice) throw new AdminProError("INVOICE_UNAVAILABLE");
    const plan = await tx.plan.findFirst({
      where: { id: input.planId, code: { in: [...PRO_PRICING_CODES] }, currency: BILLING_CURRENCY, ...(invoice ? {} : { isActive: true }) },
      select: { id: true, code: true, interval: true, price: true },
    });
    if (!plan) throw new AdminProError("PLAN_UNAVAILABLE");
    if (!(invoice?.amount ?? plan.price).equals(amount)) throw new AdminProError("AMOUNT_MISMATCH");

    const account = await openAccount(tx, input.businessId);
    const active = await findActiveProTerm(tx, account.id, now);
    const { subscriptionId, paidFrom, paidUntil } = await settleProPayment(tx, {
      transactionId, billingAccountId: account.id, plan, amount, active, now,
      description: `Оплата mamaGo PRO, платёж № ${documentNumber} от ${input.documentDate.split("-").reverse().join(".")}`,
      metadata: { source: "BANK_TRANSFER", documentNumber, documentDate: input.documentDate, confirmedById: actorId, ...(invoice ? { invoiceId: invoice.id } : {}) },
    });
    if (invoice) {
      await tx.billingInvoice.update({
        where: { id: invoice.id },
        data: { status: "PAID", transactionId, paidAt: now, periodStart: paidFrom, periodEnd: paidUntil }, select: { id: true },
      });
    }
    await logAdminAudit({
      actorId, actorRole: "ADMIN", action: "PRO_PAYMENT_CONFIRMED", entityType: "BILLING_TRANSACTION", entityId: transactionId,
      before: { paidUntil: active?.currentPeriodEnd.toISOString() ?? null, status: active?.status ?? null },
      after: { paidFrom: paidFrom.toISOString(), paidUntil: paidUntil.toISOString(), status: "ACTIVE" },
      metadata: {
        businessId: input.businessId, subscriptionId, planCode: plan.code, amount: amount.toFixed(2),
        documentNumber, documentDate: input.documentDate, ...(invoice ? { invoiceId: invoice.id } : {}),
      },
    }, tx);
    return { transactionId, subscriptionId, paidUntil: paidUntil.toISOString(), replay: false };
  });
}

/** Free PRO time given by an administrator. It is not a payment and creates no ledger entry. */
export async function grantPro(raw: z.input<typeof proGrantSchema>, actorId: string, now = new Date()) {
  const parsed = proGrantSchema.safeParse(raw);
  if (!parsed.success) throw new AdminProError("INVALID_REQUEST");
  const input = parsed.data;
  const auditId = `progrant_${sha256(`${input.businessId}:${input.requestId}`)}`;

  return prisma.$transaction(async (tx) => {
    if (!(await lockBusinessForAdmin(tx, input.businessId, actorId))) throw new AdminProError("NOT_FOUND");

    // The audit record is written with the grant, so it also identifies a repeated request.
    const previous = await tx.adminAuditLog.findFirst({
      where: { entityType: "PRO_GRANT", entityId: auditId }, select: { actorId: true, reason: true, after: true, metadata: true },
    });
    if (previous) {
      const { until } = asObject(previous.after);
      const { days, subscriptionId } = asObject(previous.metadata);
      if (previous.actorId !== actorId || previous.reason !== input.reason || days !== input.days ||
        typeof until !== "string" || typeof subscriptionId !== "string") throw new AdminProError("CONFLICT");
      return { subscriptionId, until, replay: true };
    }

    const account = await openAccount(tx, input.businessId);
    const active = await findActiveProTerm(tx, account.id, now);
    const until = new Date((active?.currentPeriodEnd ?? now).getTime() + input.days * DAY_MS);
    let subscriptionId: string;
    if (active) {
      subscriptionId = active.id;
      await tx.subscription.update({
        where: { id: active.id },
        data: { currentPeriodEnd: until, ...(active.status === "TRIALING" ? { trialEnd: until } : {}) },
        select: { id: true },
      });
    } else {
      const plan = await tx.plan.findFirst({
        where: { code: "business_pro", isActive: true, currency: BILLING_CURRENCY }, select: { id: true },
      });
      if (!plan) throw new AdminProError("PLAN_UNAVAILABLE");
      ({ id: subscriptionId } = await tx.subscription.create({
        data: {
          billingAccountId: account.id, planId: plan.id, status: "TRIALING", autoRenew: false,
          currentPeriodStart: now, currentPeriodEnd: until, trialStart: now, trialEnd: until,
        },
        select: { id: true },
      }));
    }
    await logAdminAudit({
      actorId, actorRole: "ADMIN", action: active ? "PRO_EXTENDED" : "PRO_GRANTED", entityType: "PRO_GRANT", entityId: auditId,
      before: { until: active?.currentPeriodEnd.toISOString() ?? null, status: active?.status ?? null },
      after: { until: until.toISOString(), status: active?.status ?? "TRIALING" }, reason: input.reason,
      metadata: { businessId: input.businessId, subscriptionId, days: input.days, paid: false },
    }, tx);
    return { subscriptionId, until: until.toISOString(), replay: false };
  });
}

/** What the administrator sees in the business card. */
export async function getAdminProState(businessId: string, now = new Date()) {
  const [account, plans] = await Promise.all([
    prisma.billingAccount.findUnique({ where: { businessId }, select: { id: true } }),
    prisma.plan.findMany({
      where: { code: { in: [...PRO_PRICING_CODES] }, isActive: true, currency: BILLING_CURRENCY },
      orderBy: { code: "asc" }, select: { id: true, interval: true, price: true },
    }),
  ]);
  const term = account && await findActiveProTerm(prisma, account.id, now);
  return {
    term: term ? { trial: term.status === "TRIALING", until: term.currentPeriodEnd.toISOString() } : null,
    plans: plans.map(plan => ({
      id: plan.id, label: plan.interval === "YEAR" ? "PRO на год" : "PRO на месяц", price: plan.price.toFixed(2),
    })),
  };
}
