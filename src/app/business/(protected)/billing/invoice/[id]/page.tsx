import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/server";
import { billingOwner } from "@/server/services/billing/cabinet";
import { invoiceKey } from "@/server/billing/invoiceLink";
import { getSeller } from "@/server/billing/seller";
import { loadInvoice } from "@/server/billing/loadInvoice";
import { BusinessSectionHeader } from "@/components/business/sections/BusinessSectionHeader";
import { InvoiceSheet } from "@/components/business/billing/InvoiceSheet";
import { InvoiceShare } from "@/components/business/billing/InvoiceShare";
import { invoiceStamp, readInvoice } from "@/lib/billing/invoice";
import { BUSINESS_BILLING_DOCUMENTS_HREF, businessRoute } from "@/lib/business/navigation";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Счёт на оплату" };

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const business = await billingOwner(user.id);
  if (!business) notFound();

  const { id } = await params;
  const [request, seller] = await Promise.all([loadInvoice(id, { businessId: business.id, createdById: user.id }), getSeller()]);
  if (!request) notFound();
  const invoice = readInvoice(request.body);
  // Requests made before invoices were generated still live in the conversation.
  if (!invoice) redirect(businessRoute("/support?thread=" + encodeURIComponent(id)));

  if (!seller) notFound();
  const { number, date } = invoiceStamp(id, request.createdAt);
  const key = invoiceKey(id);

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex items-center justify-between gap-3">
        <BusinessSectionHeader title="Счёт" />
        {key && <InvoiceShare path={`/invoice/${encodeURIComponent(id)}?k=${key}`} title={`Счёт № ${number} от ${date}`} />}
      </div>
      <InvoiceSheet id={id} createdAt={request.createdAt} invoice={invoice} seller={seller} />
      <p className="text-center text-[13px] text-[#6F675F]">
        Все счета хранятся в разделе{" "}
        <Link className="font-semibold text-[#0369A1]" href={BUSINESS_BILLING_DOCUMENTS_HREF}>«Счета и документы»</Link>.
      </p>
    </div>
  );
}
