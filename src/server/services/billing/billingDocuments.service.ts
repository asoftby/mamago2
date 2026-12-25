import "server-only";

import { Prisma } from "@prisma/client";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { BILLING_CURRENCY } from "@/lib/billing/money";
import { buyerSchema, invoiceBuyer, invoiceNumber, actNumber, sellerSchema } from "@/lib/billing/documents";
import { type PrintableInvoice, renderAct, renderInvoice, renderOffer } from "@/lib/billing/documentHtml";
import { addDaysLocal, getLocalDateKey, localWallClockToUtc } from "@/lib/date/localDateKey";
import { getBusinessPayer } from "@/server/business/payerProfile";
import { logAdminAudit } from "@/server/services/adminAuditLog.service";
import { AdminProError } from "./adminPro.service";
import { PRO_PRICING_CODES } from "./adminProPricing.service";
import { billingOwner } from "./cabinet";
import { lockBusinessForAdmin } from "./proPeriod";

type Tx = Prisma.TransactionClient;
const id = z.string().min(1).max(128);
const MAX_OPEN_INVOICES = 5;

export const invoiceRequestSchema = z.object({
  requestKey: z.uuid(),
  planCode: z.enum(PRO_PRICING_CODES),
  /** What the owner saw on the screen. A change since then needs a new confirmation. */
  price: z.string().max(12),
  sellerVersionId: id,
  offerVersionId: id,
  accepted: z.literal(true),
}).strict();

export type InvoiceErrorCode = "FORBIDDEN" | "INVALID_REQUEST" | "REQUISITES_INCOMPLETE" | "TERMS_CHANGED" | "TOO_MANY_OPEN" | "CONFLICT";
export class InvoiceError extends Error {
  constructor(public readonly code: InvoiceErrorCode) {
    super(code);
    this.name = "InvoiceError";
  }
}

const currentSeller = (tx: Tx | typeof prisma) =>
  tx.billingSellerVersion.findFirst({ orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { id: true, details: true } });
const currentOffer = (tx: Tx | typeof prisma) =>
  tx.billingOfferVersion.findFirst({ orderBy: { number: "desc" }, select: { id: true, number: true, publishedAt: true } });

/** Numbers have no gaps: the lock lasts until the document is committed or rolled back. */
async function nextNumber(tx: Tx, kind: "billingInvoice" | "billingAct", now: Date) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`billing-number:${kind}`}))`;
  const year = Number(getLocalDateKey(now).slice(0, 4));
  const query = { where: { year }, _max: { sequence: true } } as const;
  const last = kind === "billingInvoice" ? await tx.billingInvoice.aggregate(query) : await tx.billingAct.aggregate(query);
  return { year, sequence: (last._max.sequence ?? 0) + 1 };
}

/** Everything the owner confirms before an invoice, or null until seller data and the offer are published. */
export async function getInvoiceTerms(ownerUserId: string) {
  const [seller, offer] = await Promise.all([currentSeller(prisma), currentOffer(prisma)]);
  if (!seller || !offer) return null;
  const { profile } = await getBusinessPayer(ownerUserId);
  return { sellerVersionId: seller.id, offerVersionId: offer.id, ...invoiceBuyer(profile) };
}

export async function issueInvoice(raw: unknown, userId: string, now = new Date()) {
  const parsed = invoiceRequestSchema.safeParse(raw);
  if (!parsed.success) throw new InvoiceError("INVALID_REQUEST");
  const input = parsed.data;
  const business = await billingOwner(userId);
  if (!business) throw new InvoiceError("FORBIDDEN");
  const { buyer } = invoiceBuyer((await getBusinessPayer(userId)).profile);

  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Business" WHERE id = ${business.id} FOR NO KEY UPDATE`;
    const previous = await tx.billingInvoice.findUnique({
      where: { requestKey: input.requestKey },
      select: { id: true, businessId: true, planCode: true, amount: true, year: true, sequence: true },
    });
    if (previous) {
      if (previous.businessId !== business.id || previous.planCode !== input.planCode || previous.amount.toFixed(2) !== input.price) {
        throw new InvoiceError("CONFLICT");
      }
      return { id: previous.id, number: invoiceNumber(previous), replay: true };
    }
    if (!buyer) throw new InvoiceError("REQUISITES_INCOMPLETE");

    const [seller, offer, plan] = [
      await currentSeller(tx), await currentOffer(tx),
      await tx.plan.findFirst({
        where: { code: input.planCode, isActive: true, isVisible: true, currency: BILLING_CURRENCY, price: { gt: 0 } },
        select: { id: true, code: true, interval: true, price: true },
      }),
    ];
    if (!plan || plan.price.toFixed(2) !== input.price ||
      seller?.id !== input.sellerVersionId || offer?.id !== input.offerVersionId) throw new InvoiceError("TERMS_CHANGED");
    const open = await tx.billingInvoice.count({ where: { businessId: business.id, status: "ISSUED", dueAt: { gt: now } } });
    if (open >= MAX_OPEN_INVOICES) throw new InvoiceError("TOO_MANY_OPEN");

    const details = sellerSchema.parse(seller.details);
    const number = await nextNumber(tx, "billingInvoice", now);
    const invoice = await tx.billingInvoice.create({
      data: {
        ...number, businessId: business.id, requestKey: input.requestKey,
        planId: plan.id, planCode: plan.code, interval: plan.interval, amount: plan.price, currency: BILLING_CURRENCY,
        seller: details, buyer, offerVersionId: offer.id, acceptedById: userId, acceptedAt: now, issuedAt: now,
        dueAt: localWallClockToUtc(addDaysLocal(now, details.paymentDays), "23:59"),
      },
      select: { id: true },
    });
    return { id: invoice.id, number: invoiceNumber(number), replay: false };
  });
}

const printable = {
  id: true, year: true, sequence: true, interval: true, amount: true, status: true, issuedAt: true, dueAt: true, acceptedAt: true, paidAt: true,
  periodStart: true, periodEnd: true, seller: true, buyer: true,
  offerVersion: { select: { number: true, publishedAt: true } },
  act: { select: { year: true, sequence: true, issuedAt: true } },
} satisfies Prisma.BillingInvoiceSelect;

/** Printable page, or null when the document does not exist or belongs to another business. */
export async function getDocumentHtml(kind: string, documentId: string, user: { id: string; role: string }) {
  if (kind === "offer") {
    const offer = await prisma.billingOfferVersion.findUnique({ where: { id: documentId } });
    return offer && renderOffer(offer);
  }
  if (kind !== "invoice" && kind !== "act") return null;
  const businessId = user.role === "ADMIN" ? undefined : (await billingOwner(user.id))?.id;
  if (user.role !== "ADMIN" && !businessId) return null;
  const row = await prisma.billingInvoice.findFirst({ where: { id: documentId, businessId }, select: printable });
  if (!row) return null;
  const { offerVersion, act, ...rest } = row;
  const invoice: PrintableInvoice = {
    ...rest, amount: row.amount.toFixed(2), seller: sellerSchema.parse(row.seller), buyer: buyerSchema.parse(row.buyer),
    offerNumber: offerVersion.number, offerPublishedAt: offerVersion.publishedAt,
  };
  if (kind === "invoice") return renderInvoice(invoice);
  return act && renderAct(invoice, act);
}

const listed = {
  id: true, year: true, sequence: true, interval: true, amount: true, status: true, issuedAt: true, dueAt: true, periodEnd: true,
  act: { select: { year: true, sequence: true, issuedAt: true } },
} satisfies Prisma.BillingInvoiceSelect;

export const listBusinessInvoices = (businessId: string) =>
  prisma.billingInvoice.findMany({ where: { businessId }, orderBy: [{ issuedAt: "desc" }, { id: "desc" }], take: 30, select: listed });

/** Unpaid invoices an administrator can match with a bank payment. */
export async function listOpenInvoices(businessId: string) {
  const rows = await prisma.billingInvoice.findMany({
    where: { businessId, status: "ISSUED" }, orderBy: { issuedAt: "desc" }, take: 100,
    select: { id: true, year: true, sequence: true, planId: true, interval: true, amount: true },
  });
  return rows.map(row => ({
    id: row.id, number: invoiceNumber(row), planId: row.planId, amount: row.amount.toFixed(2),
    label: row.interval === "YEAR" ? "PRO на год" : "PRO на месяц",
  }));
}

export async function getAdminDocuments() {
  const [seller, offer, invoices] = await Promise.all([
    currentSeller(prisma), currentOffer(prisma),
    prisma.billingInvoice.findMany({
      orderBy: [{ issuedAt: "desc" }, { id: "desc" }], take: 50,
      select: { ...listed, businessId: true, business: { select: { name: true } } },
    }),
  ]);
  return { seller: seller ? sellerSchema.parse(seller.details) : null, offer, invoices };
}

export const adminDocumentSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("seller"), seller: sellerSchema }).strict(),
  /** expectedNumber keeps a repeated or concurrent publication from creating a second version. */
  z.object({ action: z.literal("offer"), text: z.string().trim().min(100).max(100_000), expectedNumber: z.number().int().min(0) }).strict(),
  z.object({ action: z.literal("cancel"), invoiceId: id, reason: z.string().trim().min(1).max(500) }).strict(),
  z.object({ action: z.literal("act"), invoiceId: id }).strict(),
]);

export async function changeDocuments(raw: unknown, actorId: string, now = new Date()) {
  const parsed = adminDocumentSchema.safeParse(raw);
  if (!parsed.success) throw new AdminProError("INVALID_REQUEST");
  const input = parsed.data;

  return prisma.$transaction(async (tx) => {
    const audit = (action: string, entityType: string, entityId: string, extra: { before?: object; after?: object; reason?: string; metadata?: object } = {}) =>
      logAdminAudit({ actorId, actorRole: "ADMIN", action, entityType, entityId, ...extra }, tx);

    if (input.action === "seller" || input.action === "offer") {
      const actor = await tx.user.findFirst({ where: { id: actorId, role: "ADMIN", status: "ACTIVE", deletedAt: null }, select: { id: true } });
      if (!actor) throw new AdminProError("NOT_FOUND");
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('billing-terms'))`;
      if (input.action === "seller") {
        const previous = await currentSeller(tx);
        const saved = await tx.billingSellerVersion.create({ data: { details: input.seller, createdById: actorId, createdAt: now }, select: { id: true } });
        await audit("BILLING_SELLER_CHANGED", "BILLING_SELLER", saved.id, { before: previous ? { id: previous.id } : undefined, after: input.seller });
        return { id: saved.id };
      }
      const number = ((await currentOffer(tx))?.number ?? 0) + 1;
      if (number !== input.expectedNumber + 1) throw new AdminProError("CONFLICT");
      const saved = await tx.billingOfferVersion.create({ data: { number, text: input.text, publishedById: actorId, publishedAt: now }, select: { id: true } });
      await audit("BILLING_OFFER_PUBLISHED", "BILLING_OFFER", saved.id, { after: { number } });
      return { id: saved.id };
    }

    const target = await tx.billingInvoice.findUnique({ where: { id: input.invoiceId }, select: { businessId: true } });
    if (!target?.businessId || !(await lockBusinessForAdmin(tx, target.businessId, actorId))) throw new AdminProError("NOT_FOUND");
    // Read again under the lock: a payment may have settled the invoice meanwhile.
    const invoice = await tx.billingInvoice.findUniqueOrThrow({
      where: { id: input.invoiceId }, select: { id: true, status: true, periodEnd: true, year: true, sequence: true, act: { select: { id: true } } },
    });
    const metadata = { businessId: target.businessId, number: invoiceNumber(invoice) };
    if (input.action === "cancel") {
      if (invoice.status === "CANCELLED") return { id: invoice.id };
      if (invoice.status !== "ISSUED") throw new AdminProError("INVOICE_UNAVAILABLE");
      await tx.billingInvoice.update({ where: { id: invoice.id }, data: { status: "CANCELLED", cancelledAt: now }, select: { id: true } });
      await audit("BILLING_INVOICE_CANCELLED", "BILLING_INVOICE", invoice.id, { before: { status: "ISSUED" }, after: { status: "CANCELLED" }, reason: input.reason, metadata });
      return { id: invoice.id };
    }
    if (invoice.act) return { id: invoice.act.id };
    if (invoice.status !== "PAID" || !invoice.periodEnd) throw new AdminProError("INVOICE_UNAVAILABLE");
    if (invoice.periodEnd > now) throw new AdminProError("PERIOD_NOT_FINISHED");
    const number = await nextNumber(tx, "billingAct", now);
    const act = await tx.billingAct.create({ data: { ...number, invoiceId: invoice.id, issuedById: actorId, issuedAt: now }, select: { id: true } });
    await audit("BILLING_ACT_ISSUED", "BILLING_INVOICE", invoice.id, { after: { act: actNumber(number) }, metadata });
    return { id: act.id };
  });
}
