import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { ReleaseHistoryPanel } from "@/components/admin/system/ReleaseHistoryPanel";
import { listReleases } from "@/server/services/release.service";

export default async function AdminSystemBuildPage() {
  const releases = await listReleases();

  return (
    <div className="space-y-6 p-4 sm:p-6">
      <AdminPageHeader
        title="Сборка"
        backHref="/admin"
      />

      <ReleaseHistoryPanel initialReleases={releases} />
    </div>
  );
}
