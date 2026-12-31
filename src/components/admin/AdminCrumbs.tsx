"use client";

import { usePathname } from "next/navigation";
import { CabinetCrumbs, useCardTitle } from "@/components/backoffice/CabinetCrumbs";
import { buildAdminCrumbs } from "@/lib/admin/adminCrumbs";

export function AdminCrumbs() {
  const model = buildAdminCrumbs(usePathname() ?? "", useCardTitle());
  return model ? <CabinetCrumbs {...model} className="px-4 pt-3 sm:px-6 sm:pt-4" /> : null;
}
