import { redirect } from "next/navigation";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminBillingDocuments } from "@/components/admin/billing/AdminBillingDocuments";
import { getCurrentUser } from "@/lib/auth/server";
import { actNumber, documentDate, documentMoney, invoiceNumber, invoiceStatus, serviceName } from "@/lib/billing/documents";
import { getAdminDocuments } from "@/server/services/billing/billingDocuments.service";

export const dynamic = "force-dynamic";

export default async function AdminBillingDocumentsPage() {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") redirect("/login");
  const { seller, offer, invoices } = await getAdminDocuments();
  const now = new Date();
  return (
    <div className="space-y-6 p-6">
      <AdminPageHeader title="Счета, акты и оферта" subtitle="Документы для оплаты PRO" />
      <AdminBillingDocuments
        seller={seller}
        offer={offer && { id: offer.id, number: offer.number, published: documentDate(offer.publishedAt) }}
        invoices={invoices.map(item => ({
          id: item.id, number: invoiceNumber(item), issued: documentDate(item.issuedAt),
          businessId: item.businessId, businessName: item.business?.name ?? "Бизнес удалён",
          service: serviceName(item.interval), amount: documentMoney(item.amount.toFixed(2)),
          status: invoiceStatus(item, now), open: item.status === "ISSUED" && item.businessId !== null,
          act: item.act && actNumber(item.act),
          actReady: item.status === "PAID" && !item.act && item.businessId !== null && item.periodEnd !== null && item.periodEnd <= now,
        }))}
      />
    </div>
  );
}
