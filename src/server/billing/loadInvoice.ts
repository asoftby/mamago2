import prisma from "@/lib/prisma";
import { INVOICE_SUBJECT } from "@/lib/billing/invoice";

/** The message that is the invoice; the rest of the thread is conversation. */
export const firstMessage = { orderBy: [{ createdAt: "asc" as const }, { id: "asc" as const }], take: 1, select: { body: true } };

/** The one query behind both invoice pages; `owner` narrows it to the cabinet of its author. */
export async function loadInvoice(id: string, owner?: { businessId: string; createdById: string }) {
  const request = await prisma.supportThread.findFirst({
    where: { id, ...owner, subject: { startsWith: INVOICE_SUBJECT } },
    select: { businessId: true, createdAt: true, messages: firstMessage },
  });
  return request && { businessId: request.businessId, createdAt: request.createdAt, body: request.messages[0]?.body ?? "" };
}

const invoiceWhere = (closed: boolean) =>
  ({ subject: { startsWith: INVOICE_SUBJECT }, status: closed ? ("CLOSED" as const) : { not: "CLOSED" as const } });

export const countOpenInvoices = () => prisma.supportThread.count({ where: invoiceWhere(false) });

/** The admin queue: invoices still waiting for money, or the closed ones. */
export function listInvoices(closed: boolean) {
  return prisma.supportThread.findMany({
    where: invoiceWhere(closed),
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 100,
    select: {
      id: true, createdAt: true, business: { select: { id: true, name: true } },
      messages: firstMessage,
    },
  });
}
