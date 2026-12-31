import { AdminSidebar } from "@/components/admin/AdminSidebar";
import { loadAdminNavCounts } from "@/lib/admin/loadAdminNavCounts";

export async function AdminSidebarWithNavCounts() {
  const counts = await loadAdminNavCounts();
  return (
    <AdminSidebar
      moderationCounts={counts.moderationCounts}
      b2bPendingVerificationCount={counts.b2bPendingVerificationCount}
    />
  );
}
