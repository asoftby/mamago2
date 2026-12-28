import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminSectionTabs } from "@/components/admin/AdminSectionTabs";
import { DIRECT_SECTION_NAV_CONFIG } from "@/lib/admin/directSectionNavConfig";

export default function AdminDirectLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-4">
      <div className="px-4 pt-4 sm:px-6 sm:pt-6">
        <AdminPageHeader
          title="Переписка"
          showBackButton
          backHref="/admin/communications"
        />
      </div>
      <AdminSectionTabs config={DIRECT_SECTION_NAV_CONFIG} />
      <div className="px-4 pb-4 sm:px-6 sm:pb-6">{children}</div>
    </div>
  );
}
