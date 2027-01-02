import { notFound, redirect } from "next/navigation";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { InvoicePayment } from "@/components/admin/billing/InvoicePayment";
import { InvoiceSheet } from "@/components/business/billing/InvoiceSheet";
import { getCurrentUser } from "@/lib/auth/server";
import prisma from "@/lib/prisma";
import { readInvoice } from "@/lib/billing/invoice";
import { loadInvoice } from "@/server/billing/loadInvoice";
import { proTerm } from "@/lib/billing/proTerms";
import { getAdminProState } from "@/server/services/billing/adminPro.service";

export const dynamic = "force-dynamic";

export default async function AdminInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") redirect("/login");
  const { id } = await params;
  const [request, thread] = await Promise.all([
    loadInvoice(id),
    prisma.supportThread.findUnique({ where: { id }, select: { status: true, business: { select: { id: true, name: true } } } }),
  ]);
  const invoice = request && readInvoice(request.body);
  if (!request || !thread) notFound();
  const term = invoice && proTerm(invoice.code);
  // The plan and the price come from the invoice, whatever the current ones are.
  const pro = invoice && term ? {
    term: (await getAdminProState(thread.business.id)).term,
    plan: { id: invoice.code, label: "PRO на " + term.period.toLowerCase(), price: invoice.amount },
  } : null;

  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4 sm:p-6">
      <AdminPageHeader title={thread.business.name} />
      <InvoicePayment id={id} businessId={thread.business.id} amount={invoice?.amount ?? null} closed={thread.status === "CLOSED"} pro={pro} />
      {invoice && <InvoiceSheet id={id} createdAt={request.createdAt} invoice={invoice} />}
    </div>
  );
}
