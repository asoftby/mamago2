import prisma from "@/lib/prisma";
import { INVOICE_SUBJECT } from "@/lib/billing/invoice";

/** The one query behind both invoice pages; `owner` narrows it to the cabinet of its author. */
export async function loadInvoice(id: string, owner?: { businessId: string; createdById: string }) {
  const request = await prisma.supportThread.findFirst({
    where: { id, ...owner, subject: { startsWith: INVOICE_SUBJECT } },
    select: { createdAt: true, messages: { orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: 1, select: { body: true } } },
  });
  return request && { createdAt: request.createdAt, body: request.messages[0]?.body ?? "" };
}

/** The admin queue: invoices still waiting for money, or the closed ones. */
export function listInvoices(closed: boolean) {
  return prisma.supportThread.findMany({
    where: { subject: { startsWith: INVOICE_SUBJECT }, status: closed ? "CLOSED" : { not: "CLOSED" } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 100,
    select: {
      id: true, createdAt: true, business: { select: { id: true, name: true } },
      messages: { orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: 1, select: { body: true } },
    },
  });
}
