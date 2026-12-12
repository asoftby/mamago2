"use client";

import { eventLandingLink, type EventLanding } from "@/lib/discovery/eventLandings";
import Link from "next/link";
import { useDiscoveryFilters } from "@/features/filters/discovery/filters.store";
import { FESTIVE_CHIP_CLASS, FestiveOccasionIcon, useActiveOccasions } from "@/components/discovery/FestiveOccasion";
import { SECTION_NAV_CHIP_HEIGHT, SECTION_NAV_CHIP_HORIZONTAL_PADDING } from "@/components/ui/sectionChipStyles";

/** `occasionSlug` renders the animated holiday style (e.g. «Новый год»). */
export type HomeQuickChip = { label: string; href: string; occasionSlug?: string };

/** Navigational chips: open a filtered catalog; do not refilter the home carousel. */
export function HomeSectionQuickChips({ chips, label }: { chips: HomeQuickChip[]; label: string }) {
  const { applied } = useDiscoveryFilters();
  if (chips.length === 0) return null;
  // Inner padding keeps the festive chip's shadow inside the scroll clip; negative/zero margins preserve the row's outer spacing.
  // Mobile: 24px from the row header to the chips (18 header margin − 2 + 8 pt) and 24px from the chips to the cards (pb-6, no mb).
  return (
    <nav aria-label={label} className="no-scrollbar -mx-4 -mt-0.5 mb-0 flex gap-2 overflow-x-auto overflow-y-hidden px-5 pb-6 pt-2 sm:-mt-1 sm:mb-[3px] [scrollbar-width:none]">
      {chips.map(chip => {
        const [path, query] = chip.href.split("?");
        const params = new URLSearchParams(query ?? "");
        // Preserve only the global audience. The destination chip owns the local category/date.
        if (applied.age.length && !params.has("age")) params.set("age", applied.age.join(","));
        return (
          <Link key={chip.href} prefetch={false} href={`${path}${params.size ? `?${params.toString()}` : ""}`}
            className={chip.occasionSlug
              ? `${FESTIVE_CHIP_CLASS} inline-flex ${SECTION_NAV_CHIP_HEIGHT} ${SECTION_NAV_CHIP_HORIZONTAL_PADDING} shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-medium focus-visible:outline-2 focus-visible:outline-primary`
              : `inline-flex ${SECTION_NAV_CHIP_HEIGHT} ${SECTION_NAV_CHIP_HORIZONTAL_PADDING} shrink-0 items-center justify-center rounded-full border border-border bg-background text-sm font-medium text-foreground transition-colors hover:border-primary/50 hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary`}>
            {chip.occasionSlug && <FestiveOccasionIcon slug={chip.occasionSlug} />}
            {chip.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function HomeEventsQuickChips({ citySlug, blockedLandings = [] }: {
  citySlug: string;
  blockedLandings?: readonly EventLanding[];
}) {
  const occasions = useActiveOccasions();
  return <HomeSectionQuickChips label="Быстрый переход к событиям" chips={[
    ...occasions.map(occasion => ({
      label: occasion.name,
      href: occasion.slug === "new-year" ? eventLandingLink(citySlug, "new-year", blockedLandings) : `/${citySlug}/events?occasion=${encodeURIComponent(occasion.slug)}`,
      occasionSlug: occasion.slug,
    })),
    { label: "Сегодня", href: eventLandingLink(citySlug, "today", blockedLandings) },
    { label: "Завтра", href: eventLandingLink(citySlug, "tomorrow", blockedLandings) },
    { label: "На выходных", href: eventLandingLink(citySlug, "weekend", blockedLandings) },
  ]} />;
}
