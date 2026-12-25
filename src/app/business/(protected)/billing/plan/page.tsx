import prisma from "@/lib/prisma";
import { redirect } from "next/navigation";
import { BusinessSectionHeader } from "@/components/business/sections/BusinessSectionHeader";
import { getCurrentUser } from "@/lib/auth/server";
import { currentPlan, proOffers } from "@/server/services/billing/cabinet";
import { InvoiceRequest } from "@/components/business/billing/InvoiceRequest";
import { ProInvoiceForm } from "@/components/business/billing/ProInvoiceForm";
import { getInvoiceTerms } from "@/server/services/billing/billingDocuments.service";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function BillingPlanPage() {

  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const business = await prisma.business.findUnique({
    where: { ownerUserId: user.id, members: { some: { userId: user.id, isActive: true, role: "OWNER" } },
      verificationStatus: "APPROVED", operationalStatus: "ACTIVE" },
    select: { id: true },
  });
  if (!business) redirect("/business/dashboard");
  const [plan, offers] = await Promise.all([currentPlan(business.id), proOffers()]);
  // Until the seller data and the offer are published, invoices go through support as before.
  const terms = offers.length ? await getInvoiceTerms(user.id) : null;
  return <div className="space-y-5">
    <BusinessSectionHeader eyebrow="ВАШ ТАРИФ" title={plan.name} description={plan.validity ?? "Бесплатный доступ"} />
    <p className="text-sm">PRO оплачивается на выбранный срок. Продвижение оплачивается отдельно с рекламного баланса. При нулевом балансе срок PRO сохраняется.</p>
    {terms ? <ProInvoiceForm offers={offers} terms={terms} /> : <InvoiceRequest businessId={business.id} offers={offers} />}
  </div>;
}
