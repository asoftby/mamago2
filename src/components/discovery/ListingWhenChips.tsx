"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarIcon } from "@/components/icons/solar";
import { useDiscoveryFilters, type WhenPreset } from "@/features/filters/discovery/filters.store";
import { whenLabel } from "@/features/filters/discovery/whenLabel";
import { EventDatesSheet } from "./EventDatesSheet";
import { hasCustomDates } from "./EventWhenFilter";
import { useActiveOccasions } from "./FestiveOccasion";
import { QUICK_CHIP_ROW_CLASS, ToggleChip } from "./quickChips";

const DAYS: Array<{ value: WhenPreset; label: string }> = [
  { value: "TODAY", label: "Сегодня" },
  { value: "TOMORROW", label: "Завтра" },
  { value: "WEEKEND", label: "На выходных" },
];

/** Повод и «когда» над списком: те же фильтры, что и в окне фильтров. */
export function ListingWhenChips() {
  const { applied, actions } = useDiscoveryFilters();
  const occasions = useActiveOccasions();
  const [open, setOpen] = useState(false);
  const row = useRef<HTMLDivElement>(null);
  const custom = hasCustomDates(applied);
  const noDates = { dateFrom: null, dateTo: null };

  const chips = [
    ...occasions.map(({ slug, name }) => ({
      key: slug, label: name, active: applied.occasionSlug === slug, occasionSlug: slug,
      toggle: () => actions.setDraft({ occasionSlug: applied.occasionSlug === slug ? null : slug }),
    })),
    ...DAYS.map(({ value, label }) => {
      const active = !custom && applied.whenPreset === value;
      return { key: label, label, active, toggle: () => actions.setDraft({ whenPreset: active ? null : value, ...noDates }) };
    }),
    {
      key: "dates", label: custom ? whenLabel(applied) : "Даты", active: custom, expanded: open,
      icon: <CalendarIcon className="h-[18px] w-[18px]" />,
      toggle: () => (custom ? actions.setDraft({ whenPreset: null, ...noDates }) : setOpen(true)),
    },
  ].sort((a, b) => Number(b.active) - Number(a.active)); // выбранные — первыми

  // Выбор изменился: ряд возвращается к началу, где стоят выбранные.
  const chosen = chips.filter((chip) => chip.active).map((chip) => chip.label).join();
  useEffect(() => {
    if (row.current) row.current.scrollLeft = 0;
  }, [chosen]);

  return (
    <>
      <div ref={row} role="group" aria-label="Повод и даты" className={QUICK_CHIP_ROW_CLASS}>
        {chips.map(({ key, label, toggle, ...chip }) => (
          <ToggleChip key={key} {...chip} onClick={toggle}>
            {label}
          </ToggleChip>
        ))}
      </div>
      <EventDatesSheet open={open} onOpenChange={setOpen} applied={applied} onApply={actions.setDraft} />
    </>
  );
}
