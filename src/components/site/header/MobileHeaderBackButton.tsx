"use client";

import { BackButton } from "@/components/ui/back-button";
import { LIQUID_GLASS } from "@/components/ui/liquid-glass";
import { useSmartBack } from "@/hooks/useSmartBack";
import { cn } from "@/lib/utils";

/**
 * «←» внутренних страниц: `router.back()` только если предыдущая запись истории принадлежит mamaGo
 * (`useSmartBack`), иначе (прямая ссылка, внешний реферер) — переход на главную города.
 * Visuals: canonical circular `BackButton`.
 */
export function MobileHeaderBackButton({ fallbackHref, glass }: { fallbackHref: string; glass?: boolean }) {
  const goBack = useSmartBack(fallbackHref);
  return <BackButton aria-label="Назад" onClick={goBack} className={glass ? cn("h-11 w-11", LIQUID_GLASS) : undefined} />;
}
