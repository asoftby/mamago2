"use client";

import type { ReactNode } from "react";
import { CloseIcon } from "@/components/icons/solar";
import { SECTION_NAV_CHIP_HEIGHT, SECTION_NAV_CHIP_HORIZONTAL_PADDING } from "@/components/ui/sectionChipStyles";
import { FESTIVE_CHIP_CLASS, FestiveOccasionIcon } from "./FestiveOccasion";

/** Быстрые чипы: один вид на главной, над списком и в окне фильтров. */
const BASE = `inline-flex ${SECTION_NAV_CHIP_HEIGHT} ${SECTION_NAV_CHIP_HORIZONTAL_PADDING} shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full font-medium focus-visible:outline-2 focus-visible:outline-primary`;

export const quickChipClass = (active = false) =>
  `${BASE} text-[15px] transition-colors ${active ? "bg-[#EF8759] text-white" : "bg-[#F6F1E9] text-[#141210] hover:bg-[#ECE6DD]"}`;

export const festiveChipClass = `${FESTIVE_CHIP_CLASS} ${BASE} text-sm`;

// Прокрутка обрезает всё за краем, поэтому тени праздничного чипа нужно место (до 22px вниз);
// отрицательные отступы возвращают раскладку на прежнее место.
export const QUICK_CHIP_ROW_CLASS = "no-scrollbar -mx-6 flex gap-1.5 overflow-x-auto overflow-y-hidden px-6 py-6 -my-[18px] [scrollbar-width:none] lg:-mx-4 lg:gap-2 lg:px-4";

/** Чип-переключатель: выбранный показывает крестик, повторное нажатие снимает выбор. */
export function ToggleChip({ active, occasionSlug, icon, expanded, disabled, onClick, children }: {
  active: boolean;
  /** Праздничный стиль (например, «Новый год»). */
  occasionSlug?: string;
  icon?: ReactNode;
  expanded?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" aria-pressed={active} aria-expanded={expanded} disabled={disabled} onClick={onClick}
      className={occasionSlug ? festiveChipClass : quickChipClass(active)}>
      {occasionSlug ? <FestiveOccasionIcon slug={occasionSlug} /> : icon}
      {children}
      {active && <CloseIcon aria-hidden className="-mr-1 h-4 w-4 shrink-0" />}
    </button>
  );
}
