"use client";

import { usePathname } from "next/navigation";
import { CabinetCrumbs, useCardTitle } from "@/components/backoffice/CabinetCrumbs";
import { buildBusinessCabinetNavModel } from "@/lib/business/cabinetCrumbs";

/** Крошки кабинета: живут в BusinessShell, поэтому есть на каждом экране, кроме главной. */
export function BusinessCabinetNav() {
  const { showBack, crumbs, parentHref } = buildBusinessCabinetNavModel(usePathname() ?? "");
  const cardTitle = useCardTitle();
  if (!showBack) return null;

  const parent = { href: parentHref, label: crumbs.find((crumb) => crumb.href === parentHref)?.label ?? crumbs[0]!.label };
  return (
    <CabinetCrumbs crumbs={cardTitle ? [...crumbs, { label: cardTitle }] : crumbs} parent={parent} className="!mb-2" />
  );
}
