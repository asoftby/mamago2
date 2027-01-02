import { WorkProfile } from "@/components/account/WorkProfile";
import { getSupportUnreadCount } from "@/lib/admin/getSupportUnreadCount";
import { getCurrentUser } from "@/lib/auth/server";
import { getMyBusiness } from "@/server/business/getMyBusiness";
import { billingOwner, currentPlan } from "@/server/services/billing/cabinet";

export const metadata = { title: "Профиль" };

export default async function BusinessProfilePage() {
  const user = await getCurrentUser();
  const [owned, cabinet] = user ? await Promise.all([billingOwner(user.id), getMyBusiness(user.id)]) : [null, null];
  // Тариф собственной компании не показываем, когда открыта другая.
  const business = owned && owned.id === cabinet?.id ? owned : null;
  const [plan, supportUnread] = await Promise.all([
    business ? currentPlan(business.id) : null,
    user ? getSupportUnreadCount(user.id, "BUSINESS") : 0,
  ]);
  return <WorkProfile surface="business" plan={plan} supportUnread={supportUnread} />;
}
