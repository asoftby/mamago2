import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminNotificationPoliciesClient } from "./AdminNotificationPoliciesClient";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default function AdminCommunicationsNotificationsPage() {
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <AdminPageHeader
        title="Уведомления"
        showBackButton
      />

      <AdminNotificationPoliciesClient />
    </div>
  );
}
