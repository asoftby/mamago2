import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { InvoiceSheet } from "@/components/business/billing/InvoiceSheet";
import { readInvoice } from "@/lib/billing/invoice";
import { isInvoiceKey } from "@/server/billing/invoiceLink";
import { loadInvoice } from "@/server/billing/loadInvoice";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Счёт на оплату — mamaGo", robots: { index: false, follow: false }, referrer: "no-referrer" };

/** The invoice by its shared link: no sign-in, no cabinet, nothing but the document. */
export default async function SharedInvoicePage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ k?: string | string[] }>;
}) {
  const [{ id }, { k }] = await Promise.all([params, searchParams]);
  if (!isInvoiceKey(id, k)) notFound();
  const request = await loadInvoice(id);
  const invoice = request && readInvoice(request.body);
  if (!request || !invoice) notFound();

  return (
    <main className="min-h-dvh bg-[#FBF8F4] px-4 py-6">
      <div className="mx-auto max-w-2xl space-y-4">
        <InvoiceSheet id={id} createdAt={request.createdAt} invoice={invoice} />
      </div>
    </main>
  );
}
