"use client";

import { TuningIcon } from "@/components/icons/solar";
import { cn } from "@/lib/utils";
import { useRefinementFilters } from "@/contexts/RefinementFiltersContext";
import type { Intent } from "@/lib/intent";
import { useSecondaryFiltersFromUrl } from "@/features/filters/discovery/useSecondaryFiltersFromUrl";
import { useDiscoveryFilters } from "@/features/filters/discovery/filters.store";
import { getEventRefinementCount } from "@/components/discovery/EventAdvancedFilters";

interface MobileFilterButtonProps {
  intent?: Intent | string;
  className?: string;
}

export function MobileFilterButton({ intent, className }: MobileFilterButtonProps) {
  const { setIsOpen, setCurrentIntent } = useRefinementFilters();
  const safeIntent = intent as Intent | null;
  const { activeCount: secondaryActiveCount } = useSecondaryFiltersFromUrl(safeIntent);
  const { applied } = useDiscoveryFilters();
  // «Куда пойти», «Занятия» and «Праздник» keep their filters in the URL, and the badge counts them.
  const activeCount = safeIntent === "kuda" || safeIntent === "classes" || safeIntent === "birthday" ? getEventRefinementCount(applied) : secondaryActiveCount;

  const handleClick = () => {
    if (intent) {
      setCurrentIntent(intent);
    }
    setIsOpen(true);
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      className={cn(
        // Круг как лого в шапке (40px); зона нажатия шире — 48px.
        "relative flex h-10 w-10 after:absolute after:-inset-1 shrink-0 items-center justify-center rounded-full outline-none transition-transform focus-visible:ring-2 focus-visible:ring-[#EF8759] active:scale-[0.98]",
        activeCount > 0 ? "bg-[#FFE8DC] text-[#A84A22]" : "bg-[#F6F1E9] text-[#141210]",
        className,
      )}
      aria-label={activeCount > 0 ? `Фильтры, активно: ${activeCount}` : "Открыть фильтры"}
    >
      <TuningIcon className="h-5 w-5" />

      {/* Точка, а не число: цифры в шапке остаются только у уведомлений. */}
      {activeCount > 0 && (
        <span aria-hidden className="absolute right-0 top-0 h-2.5 w-2.5 rounded-full border-2 border-white bg-[#EF8759]" />
      )}
    </button>
  );
}
