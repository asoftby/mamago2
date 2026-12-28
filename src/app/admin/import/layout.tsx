import React from "react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminSectionTabs } from "@/components/admin/AdminSectionTabs";
import { IMPORT_SECTION_NAV_CONFIG } from "@/lib/admin/importSectionNavConfig";

export default function ImportLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-full">
      <div className="px-4 pt-4 sm:px-6 sm:pt-6">
        <AdminPageHeader title="Импорт" />
      </div>
      <AdminSectionTabs config={IMPORT_SECTION_NAV_CONFIG} />
      <div className="mx-auto max-w-7xl">{children}</div>
    </div>
  );
}
