"use client";

import { useEffect } from "react";
import { X } from "lucide-react";
import { ChipsRow } from "@/components/ui/chips-row";
import { EventDateRangePicker } from "./EventDateRangePicker";
import { Chip } from "@/components/ui/Chip";
import { FESTIVE_CHIP_CLASS, FestiveOccasionIcon } from "./FestiveOccasion";
import { DiscoveryWhoFilter } from "./DiscoveryWhoFilter";
import { useDiscoveryFilters, type WhenPreset } from "@/features/filters/discovery/filters.store";

const PRESETS: Array<{ value: Exclude<WhenPreset, null>; label: string }> = [
  { value: "TODAY", label: "Сегодня" },
  { value: "TOMORROW", label: "Завтра" },
  { value: "WEEKEND", label: "Выходные" },
];

export function EventQuickFilters({ activeOccasions = [] }: {
  activeOccasions?: Array<{ slug: string; name: string }>;
}) {
  const { applied, actions } = useDiscoveryFilters();

  // Nearby has no executable proximity semantics yet. Clean old/shared URLs as
  // well as hiding the control so it can never remain a silent constraint.
  useEffect(() => {
    if (applied.nearby) actions.setDraft({ nearby: false });
  }, [actions, applied.nearby]);

  useEffect(() => {
    if (applied.occasionSlug && !activeOccasions.some((occasion) => occasion.slug === applied.occasionSlug)) {
      actions.setDraft({ occasionSlug: null });
    }
  }, [activeOccasions, applied.occasionSlug, actions]);

  // Inner padding keeps the festive chip's shadow inside the scroll clip; negative/zero margins preserve the row's outer spacing.
  return (
    <div className="-mx-4 -mt-2 mb-0 flex items-center gap-3 overflow-x-auto scroll-smooth px-4 pb-6 pt-2 [scrollbar-width:none]" aria-label="Быстрые фильтры событий">
      {activeOccasions.map((occasion) => (
        <Chip
          key={occasion.slug}
          active={applied.occasionSlug === occasion.slug}
          aria-pressed={applied.occasionSlug === occasion.slug}
          className={`${FESTIVE_CHIP_CLASS} h-11 shrink-0 gap-2 whitespace-nowrap px-5`}
          onClick={() => actions.setDraft({
            occasionSlug: applied.occasionSlug === occasion.slug ? null : occasion.slug,
          })}
        >
          <FestiveOccasionIcon slug={occasion.slug} />
          {occasion.name}
          {applied.occasionSlug === occasion.slug && (
            <X className="hidden h-3.5 w-3.5 md:block" aria-hidden="true" />
          )}
        </Chip>
      ))}
      <DiscoveryWhoFilter />
      <ChipsRow
        className="contents [&>div]:contents"
        items={PRESETS.map((preset) => {
          const active = applied.whenPreset === preset.value;
          return {
            id: preset.value,
            label: (
              <span className="inline-flex items-center gap-2">
                {preset.label}
                {active && <X className="hidden h-3.5 w-3.5 md:block" aria-hidden="true" />}
              </span>
            ),
            active,
            onClick: () => actions.setDraft({ whenPreset: active ? null : preset.value, dateFrom: null, dateTo: null }),
          };
        })}
      />
      <EventDateRangePicker applied={applied} onApply={actions.setDraft} />
    </div>
  );
}
