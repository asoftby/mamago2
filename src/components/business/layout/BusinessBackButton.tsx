"use client";

import { usePathname } from "next/navigation";
import { BackButton } from "@/components/ui/back-button";
import { buildBusinessCabinetNavModel } from "@/lib/business/cabinetCrumbs";

/** «Назад» кабинета: туда, откуда пришли; при прямом заходе на уровень выше. */
export function BusinessBackButton() {
  const { showBack, parentHref } = buildBusinessCabinetNavModel(usePathname() ?? "");
  return showBack ? <BackButton aria-label="Назад" href={parentHref} /> : null;
}
