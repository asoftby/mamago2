import { WorkProfile } from "@/components/account/WorkProfile";
import { getSupportUnreadCount } from "@/lib/admin/getSupportUnreadCount";
import { getCurrentUser } from "@/lib/auth/server";
import { billingOwner, currentPlan } from "@/server/services/billing/cabinet";

export const metadata = { title: "Профиль" };

export default async function BusinessProfilePage() {
  const user = await getCurrentUser();
  const business = user ? await billingOwner(user.id) : null;
  const [plan, supportUnread] = await Promise.all([
    business ? currentPlan(business.id) : null,
    user ? getSupportUnreadCount(user.id, "BUSINESS") : 0,
  ]);
  return <WorkProfile surface="business" plan={plan} supportUnread={supportUnread} />;
}
