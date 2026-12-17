import { billingOwner } from "@/server/services/billing/cabinet";
import { redirect } from "next/navigation";
import { BusinessSectionHeader } from "@/components/business/sections/BusinessSectionHeader";
import { getCurrentUser } from "@/lib/auth/server";
import { currentPlan, proOffers } from "@/server/services/billing/cabinet";
import { InvoiceRequest } from "@/components/business/billing/InvoiceRequest";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function BillingPlanPage() {

  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const business = await billingOwner(user.id);
  if (!business) redirect("/business/dashboard");
  const [plan, offers] = await Promise.all([currentPlan(business.id), proOffers()]);
  return <div className="space-y-5">
    <BusinessSectionHeader eyebrow="ВАШ ТАРИФ" title={plan.name} description={plan.validity ?? "Бесплатный доступ"} />
    <p className="text-sm">PRO оплачивается на выбранный срок. Продвижение оплачивается отдельно с рекламного баланса. При нулевом балансе срок PRO сохраняется.</p>
    <InvoiceRequest businessId={business.id} offers={offers} />
  </div>;
}
