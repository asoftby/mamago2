"use client";

import { usePathname, useRouter } from "next/navigation";
import { BackButton } from "@/components/ui/back-button";
import { buildBusinessCabinetNavModel } from "@/lib/business/cabinetCrumbs";

/**
 * «Назад» кабинета: всегда на уровень выше (раздел → главная, вложенный экран → раздел).
 * Если родитель и есть предыдущая запись истории, возвращаемся в неё — с вкладкой и прокруткой.
 */
export function BusinessBackButton() {
  const router = useRouter();
  const { showBack, parentHref } = buildBusinessCabinetNavModel(usePathname() ?? "");
  if (!showBack) return null;

  const goUp = () => {
    const previous: unknown = window.history.state?.__mamagoPreviousPath;
    if (typeof previous === "string" && previous.split("?")[0] === parentHref) router.back();
    else router.push(parentHref);
  };

  return <BackButton aria-label="Назад" onClick={goUp} />;
}
