"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { X } from "@/components/icons/solar";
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

  const row = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(0);
  const presetLabel = PRESETS.find(({ value }) => value === applied.whenPreset)?.label;
  const hasDate = Boolean(presetLabel || applied.dateFrom || applied.dateTo);
  const hasWho = Boolean(applied.age.length || applied.profile || applied.adultOnly);
  const selection = JSON.stringify([applied.whenPreset, applied.dateFrom, applied.dateTo,
    applied.age, applied.profile, applied.adultOnly, applied.occasionSlug]);

  useEffect(() => {
    const rail = row.current;
    if (!rail) return;
    const reset = () => rail.scrollTo({ left: 0, behavior: "auto" });
    reset();
    window.addEventListener("pageshow", reset);
    const active = Array.from(rail.querySelectorAll<HTMLElement>("[data-selected]"));
    const measure = () => {
      const edge = rail.getBoundingClientRect().right - 16;
      const ends = active.map(el => el.getBoundingClientRect().right);
      setMore(ends.some(end => end > edge + 1) ? ends.filter(end => end > edge - 52).length : 0);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(rail);
    active.forEach(el => observer.observe(el));
    rail.addEventListener("scroll", measure, { passive: true });
    return () => {
      observer.disconnect();
      rail.removeEventListener("scroll", measure);
      window.removeEventListener("pageshow", reset);
    };
  }, [selection, activeOccasions.length]);

  const occasions = activeOccasions.map((occasion) => {
      const active = applied.occasionSlug === occasion.slug;
      const patch = { occasionSlug: applied.occasionSlug === occasion.slug ? null : occasion.slug };
      const content = <>
        <FestiveOccasionIcon slug={occasion.slug} />
        {occasion.name}
        {active && <X className="h-3.5 w-3.5" aria-hidden="true" />}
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
    });
  const who = <DiscoveryWhoFilter />;
  const presets = (
    <ChipsRow
        className="contents [&>div]:contents"
        items={PRESETS.filter((preset) => preset.value !== applied.whenPreset).map((preset) => {
          const patch = { whenPreset: preset.value, dateFrom: null, dateTo: null };
          const landing = getDateLanding(preset.value);
          return {
            id: preset.value,
            label: preset.label,
            href: useLinks && landing ? chipHref(landing, false, patch) : undefined,
            onNavigate: actions.cancelPendingWrite,
            onClick: () => actions.setDraft(patch),
          };
        })}
      />
  );
  const date = <EventDateRangePicker applied={applied} onApply={actions.setDraft} presetLabel={presetLabel} />;
  const items = [
    ...occasions.map((node, index) => ({
      id: "occasion-" + activeOccasions[index].slug, node,
      rank: activeOccasions[index].slug === applied.occasionSlug ? 2 : 3,
    })),
    { id: "who", node: who, rank: hasWho ? 1 : 3 },
    { id: "presets", node: presets, rank: 3 },
    { id: "date", node: date, rank: hasDate ? 0 : 3 },
  ].sort((a, b) => a.rank - b.rank);

  return (
    <div className="relative min-w-0">
      <div ref={row} className="-mx-4 -mt-2 mb-0 flex items-center gap-3 overflow-x-auto scroll-smooth px-4 pb-6 pt-2 [scrollbar-width:none] motion-reduce:scroll-auto" aria-label="Быстрые фильтры событий">
        {items.map(({ id, node, rank }) => (
          <div key={id} data-selected={rank < 3 || undefined} className={id === "presets" ? "contents" : "flex shrink-0"}>
            {node}
          </div>
        ))}
      </div>
      {more > 0 && (
        <button type="button" className="absolute right-0 top-2 h-11 w-11 rounded-full border bg-white shadow-sm"
          aria-label={`Показать ещё выбранные фильтры: ${more}`}
          onClick={() => {
            const rail = row.current;
            if (!rail) return;
            const edge = rail.getBoundingClientRect().right - 68;
            const next = Array.from(rail.querySelectorAll<HTMLElement>("[data-selected]"))
              .find(el => el.getBoundingClientRect().right > edge);
            if (next) rail.scrollBy({ left: Math.max(rail.clientWidth / 2, next.getBoundingClientRect().left - rail.getBoundingClientRect().left - 16) });
          }}>
          +{more}
        </button>
      )}
    </div>
  );
}
