import { AdminStats } from "@/components/admin/AdminStats";
import { adminPath } from "@/lib/routing/surface";
import { getDirectOverviewStats } from "@/server/services/direct/directAdmin.service";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function AdminDirectOverviewPage() {
  const stats = await getDirectOverviewStats();

  return (
    <AdminStats items={[
      { label: "Жалобы ждут", value: stats.pendingComplaints, href: adminPath("/communications/direct/complaints"), alert: stats.pendingComplaints > 0 },
      { label: "Без ответа бизнеса", value: stats.businessesWithoutReply, href: adminPath("/communications/direct/dialogs?filter=NO_BUSINESS_REPLY"), alert: stats.businessesWithoutReply > 0 },
      { label: "Диалогов", value: stats.totalDialogs, href: adminPath("/communications/direct/dialogs") },
      { label: "Активных обращений", value: stats.activeThreads },
      { label: "Новых за 24 часа", value: stats.newOccasions24h },
      { label: "Сообщений за 24 часа", value: stats.messages24h },
      { label: "Заблокировано", value: stats.blockedThreads },
      { label: "Скрытых сообщений", value: stats.hiddenMessages },
    ]} />
  );
}
