"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { X } from "lucide-react";
import { ChipsRow } from "@/components/ui/chips-row";
import { EventDateRangePicker } from "./EventDateRangePicker";
import { Chip } from "@/components/ui/Chip";
import { FESTIVE_CHIP_CLASS, FestiveOccasionIcon } from "./FestiveOccasion";
import { DiscoveryWhoFilter } from "./DiscoveryWhoFilter";
import { eventLandingLink, eventListingFilterHref, getDateLanding, parseEventLandingPath, type EventLanding } from "@/lib/discovery/eventLandings";
import { serializeAppliedToSearchParams, useDiscoveryFilters, type DiscoveryFilters, type WhenPreset } from "@/features/filters/discovery/filters.store";

const NO_BLOCKED_LANDINGS: readonly EventLanding[] = [];

const PRESETS: Array<{ value: Exclude<WhenPreset, null>; label: string }> = [
  { value: "TODAY", label: "Сегодня" },
  { value: "TOMORROW", label: "Завтра" },
  { value: "WEEKEND", label: "Выходные" },
];

export function EventQuickFilters({ city, guest, activeOccasions = [], blockedLandings = NO_BLOCKED_LANDINGS }: {
  blockedLandings?: readonly EventLanding[];
  city: string;
  guest: boolean;
  activeOccasions?: Array<{ slug: string; name: string }>;
}) {
  const { applied, actions } = useDiscoveryFilters(blockedLandings);
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const routeLanding = parseEventLandingPath(pathname)?.landing;
  const listingPath = `/${city}/events`;
  const useLinks = guest && (pathname === listingPath || Boolean(routeLanding));

  function chipHref(landing: EventLanding, active: boolean, patch: Partial<DiscoveryFilters>) {
    const params = serializeAppliedToSearchParams(searchParams, { ...applied, ...patch });
    const target = active
      ? (routeLanding ? pathname : listingPath)
      : eventLandingLink(city, landing, blockedLandings).split("?")[0];
    return eventListingFilterHref(target, params);
  }

  // Nearby has no executable proximity semantics yet. Clean old/shared URLs as
  // well as hiding the control so it can never remain a silent constraint.
  useEffect(() => {
    if (applied.nearby) actions.setDraft({ nearby: false });
  }, [actions, applied.nearby]);

  useEffect(() => {
    if (applied.occasionSlug && routeLanding !== applied.occasionSlug && !activeOccasions.some((occasion) => occasion.slug === applied.occasionSlug)) {
      actions.setDraft({ occasionSlug: null });
    }
  }, [activeOccasions, applied.occasionSlug, actions, routeLanding]);

  // Inner padding keeps the festive chip's shadow inside the scroll clip; negative/zero margins preserve the row's outer spacing.
  return (
    <div className="-mx-4 -mt-2 mb-0 flex items-center gap-3 overflow-x-auto scroll-smooth px-4 pb-6 pt-2 [scrollbar-width:none]" aria-label="Быстрые фильтры событий">
      {activeOccasions.map((occasion) => {
        const active = applied.occasionSlug === occasion.slug;
        const patch = { occasionSlug: applied.occasionSlug === occasion.slug ? null : occasion.slug };
        const content = <>
          <FestiveOccasionIcon slug={occasion.slug} />
          {occasion.name}
          {active && <X className="hidden h-3.5 w-3.5 md:block" aria-hidden="true" />}
        </>;
        const className = `${FESTIVE_CHIP_CLASS} h-11 shrink-0 gap-2 whitespace-nowrap px-5`;
        if (useLinks && occasion.slug === "new-year") {
          return <Chip key={occasion.slug} active={active} className={className} asChild>
            <Link href={chipHref(occasion.slug, active, patch)} prefetch={false} scroll={false}
              aria-label={active ? `Сбросить фильтр «${occasion.name}»` : undefined} onNavigate={actions.cancelPendingWrite}>
              {content}
            </Link>
          </Chip>;
        }
        return <Chip key={occasion.slug} active={applied.occasionSlug === occasion.slug}
          aria-pressed={active} className={className} type="button" onClick={() => actions.setDraft(patch)}>
          {content}
        </Chip>;
      })}
      <DiscoveryWhoFilter />
      <ChipsRow
        className="contents [&>div]:contents"
        items={PRESETS.map((preset) => {
          const active = applied.whenPreset === preset.value;
          const patch = { whenPreset: active ? null : preset.value, dateFrom: null, dateTo: null };
          const landing = getDateLanding(preset.value);
          return {
            id: preset.value,
            label: (
              <span className="inline-flex items-center gap-2">
                {preset.label}
                {active && <X className="hidden h-3.5 w-3.5 md:block" aria-hidden="true" />}
              </span>
            ),
            active,
            href: useLinks && landing ? chipHref(landing, active, patch) : undefined,
            onNavigate: actions.cancelPendingWrite,
            linkLabel: active ? `Сбросить фильтр «${preset.label}»` : undefined,
            onClick: () => actions.setDraft(patch),
          };
        })}
      />
      <EventDateRangePicker applied={applied} onApply={actions.setDraft} />
    </div>
  );
}
