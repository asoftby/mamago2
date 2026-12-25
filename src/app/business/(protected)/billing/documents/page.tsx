import { getCurrentUser } from "@/lib/auth/server";
import { BusinessSectionHeader } from "@/components/business/sections/BusinessSectionHeader";
import { redirect } from "next/navigation";
import prisma from "@/lib/prisma";
import Link from "next/link";
import { businessRoute } from "@/lib/business/navigation";
import { actNumber, documentDate, documentMoney, invoiceNumber, invoiceStatus, serviceName } from "@/lib/billing/documents";
import { listBusinessInvoices } from "@/server/services/billing/billingDocuments.service";

// Force dynamic rendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function BillingDocumentsPage() {

  const user = await getCurrentUser();

  if (!user) {
    redirect("/login");
  }

  // Get user's business
  const business = await prisma.business.findUnique({
    where: { ownerUserId: user.id, members: { some: { userId: user.id, isActive: true, role: "OWNER" } } },
    select: { id: true },
  });

  if (!business) {
    redirect("/business/onboarding");
  }

  const [invoices, requests] = await Promise.all([listBusinessInvoices(business.id), prisma.supportThread.findMany({
    where: { businessId: business.id, createdById: user.id, subject: { startsWith: "Счёт на " } },
    orderBy: { createdAt: "desc" }, take: 30, select: { id: true, subject: true, createdAt: true },
  })]);

  return (
    <div className="space-y-6">
      <BusinessSectionHeader
        eyebrow="КАБИНЕТ"
        title="Документы"
        description="Счета и акты. Чтобы сохранить PDF, откройте документ и выберите печать."
      />
      {invoices.length + requests.length === 0 && <p>Документов пока нет.</p>}
      {invoices.map(item => (
        <article key={item.id} className="space-y-1 rounded-xl border bg-white p-4 text-sm">
          <div className="flex flex-wrap justify-between gap-2">
            <h2 className="font-semibold">Счёт № {invoiceNumber(item)} от {documentDate(item.issuedAt)}</h2>
            <span>{invoiceStatus(item)}</span>
          </div>
          <p>{serviceName(item.interval)} · {documentMoney(item.amount.toFixed(2))}{item.status === "ISSUED" && `, оплатить до ${documentDate(item.dueAt)}`}</p>
          <div className="flex flex-wrap gap-4">
            <a className="underline" target="_blank" rel="noreferrer" href={`/api/billing/documents/invoice/${item.id}`}>Открыть счёт</a>
            {item.act && <a className="underline" target="_blank" rel="noreferrer" href={`/api/billing/documents/act/${item.id}`}>Акт № {actNumber(item.act)}</a>}
          </div>
        </article>
      ))}
      {requests.length > 0 && <h2 className="font-semibold">Заявки в поддержку</h2>}
      {requests.map(item => (
        <Link key={item.id} className="block rounded-xl border bg-white p-4" href={businessRoute("/support?thread=" + encodeURIComponent(item.id))}>
          {item.subject} · {item.createdAt.toLocaleDateString("ru-BY", { timeZone: "Europe/Minsk" })} →
        </Link>
      ))}
    </div>
  );
}
