import { billingOwner, proOffers } from "@/server/services/billing/cabinet";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { getCurrentUser } from "@/lib/auth/server";
import { notifySupportMessage } from "@/server/support/supportNotifications";
import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/security/rateLimit";
import { getBusinessMembership } from "@/server/permissions/business-permissions";
import { getBusinessPayer } from "@/server/business/payerProfile";
import { INVOICE_SUBJECT, writeInvoice } from "@/lib/billing/invoice";
import { getCurrentOffer } from "@/server/billing/currentOffer";
import { invoicePayer } from "@/lib/billing/payer";
import { getSeller } from "@/server/billing/seller";
import { isSupportStaff, requireSupportBusinessAccess, requireSupportMessageActor, SupportAccessError } from "@/server/support/supportAccess";
import { PRO_SALE_CODES } from "@/lib/billing/proTerms";

const invoiceInput = z.object({
  businessId: z.string().min(1),
  requestKey: z.string().uuid(),
  invoice: z.object({ code: z.enum(["advertising", ...PRO_SALE_CODES]), price: z.string().optional(), offer: z.string().max(200).optional() }),
});

const createInput = z.object({
  businessId: z.string().min(1),
  subject: z.string().trim().min(3).max(160),
  body: z.string().trim().min(1).max(3000),
  requestKey: z.string().uuid().optional(),
});
function failure(e: unknown) {
  if (e instanceof SupportAccessError) return NextResponse.json({ error: e.message }, { status: e.status });
  if (e instanceof z.ZodError) return NextResponse.json({ error: "Validation error" }, { status: 400 });
  console.error("[support] request failed", e);
  return NextResponse.json({ error: "Internal server error" }, { status: 500 });
}
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const cursor = request.nextUrl.searchParams.get("cursor") ?? undefined;
  const businessId = request.nextUrl.searchParams.get("businessId");
  try {
    if (!isSupportStaff(user) && !businessId) return NextResponse.json({ error: "businessId required" }, { status: 400 });
    if (businessId) await requireSupportBusinessAccess(user, businessId);
    const where = isSupportStaff(user)
      ? (businessId ? { businessId } : {})
      : { businessId: businessId! };
    const threads = await prisma.supportThread.findMany({
      where, orderBy: [{ lastMessageAt: "desc" }, { id: "desc" }],
      take: 21, ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      select: { id: true, businessId: true, subject: true, status: true, lastMessageAt: true, createdAt: true, business: { select: { name: true } } },
    });
    return NextResponse.json({ threads: threads.slice(0, 20), nextCursor: threads.length > 20 ? threads[19].id : null });
  } catch (e) { return failure(e); }
}
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const limit = await checkRateLimit(`support_create:${user.id}`, 5, 60 * 1000);
  if (!limit.allowed) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  try {
    const raw = await request.json();
    let input;
    if (raw?.invoice) {
      if (request.headers.get("sec-fetch-site") === "cross-site" ||
          !request.headers.get("content-type")?.startsWith("application/json")) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      const requestData = invoiceInput.parse(raw);
      const business = await billingOwner(user.id);
      if (business?.id !== requestData.businessId) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      const { invoice } = requestData;
      // No invoice without complete details of both sides.
      const seller = await getSeller();
      if (!seller) return NextResponse.json({ error: "Invoices unavailable" }, { status: 409 });
      let subject: string;
      let service: string;
      let amount = invoice.price ?? "";
      if (invoice.code === "advertising") {
        // The sum goes on the invoice, not into the deposit: it is credited after payment.
        if (!/^\d{1,5}\.\d{2}$/.test(amount) || Number(amount) < 5) {
          return NextResponse.json({ error: "Invalid amount" }, { status: 400 });
        }
        service = "Пополнение баланса на продвижение в mamaGo";
        subject = INVOICE_SUBJECT + "пополнение баланса · " + amount + " BYN";
      } else {
        const plan = (await proOffers()).find(p => p.code === invoice.code);
        if (!plan || plan.price !== invoice.price) return NextResponse.json({ error: "Offer changed" }, { status: 409 });
        amount = plan.price;
        service = "Тариф PRO в mamaGo, " + plan.period.toLowerCase();
        subject = INVOICE_SUBJECT + "PRO · " + plan.period + " · " + amount + " BYN";
      }
      const { profile } = await getBusinessPayer(user.id);
      const payer = invoicePayer(profile);
      if (!profile || !payer) return NextResponse.json({ error: "Payer required" }, { status: 409 });
      const address = "legalAddress" in profile ? profile.legalAddress ?? "" : "";
      const offer = await getCurrentOffer();
      // The invoice goes out only under the edition the business has been shown.
      if (offer && invoice.offer !== offer.offer) return NextResponse.json({ error: "Offer changed" }, { status: 409 });
      const body = writeInvoice({ code: invoice.code, seller, service, amount, payer: payer.name, unp: payer.unp, address, offer: offer?.offer ?? "", offerDate: offer?.offerDate ?? "" });
      // Written by the server: the length limit of typed messages does not apply.
      input = { businessId: requestData.businessId, requestKey: requestData.requestKey, subject, body };
    } else {
      input = createInput.parse(raw);
      // Invoices are written by the server only, never typed by hand.
      if (input.subject.startsWith(INVOICE_SUBJECT)) return NextResponse.json({ error: "Validation error" }, { status: 400 });
    }
    // An active OWNER/MANAGER membership is required, even for a platform admin.
    const membership = await getBusinessMembership(user.id, input.businessId);
    requireSupportMessageActor(user, "BUSINESS", Boolean(membership));
    const requestKey = input.requestKey ?? randomUUID();
    const select = {
      id: true, businessId: true, createdById: true, subject: true, status: true,
      messages: { select: { id: true }, take: 1 },
    } as const;
    const create = {
      id: randomUUID(), requestKey,
      businessId: input.businessId, createdById: user.id, subject: input.subject,
      messages: { create: { id: randomUUID(), authorId: user.id, actor: "BUSINESS" as const, body: input.body } },
    };
    const thread = await prisma.supportThread.upsert({
      where: { requestKey }, create, update: {}, select,
    });
    if (thread.businessId !== input.businessId || thread.createdById !== user.id || thread.subject !== input.subject) {
      throw new SupportAccessError(409, "Request key already used");
    }
    const messageId = thread.messages[0]?.id;
    if (messageId) await notifySupportMessage({
      threadId: thread.id, businessId: thread.businessId, messageId,
      senderId: user.id, actor: "BUSINESS",
    });
    return NextResponse.json({ id: thread.id, businessId: thread.businessId, status: thread.status }, { status: 201 });
  } catch (e) { return failure(e); }
}
