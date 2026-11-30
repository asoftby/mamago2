"use client";

import Link from "next/link";
import { OccasionQuickChip } from "@/components/discovery/OccasionQuickChip";
import { useDiscoveryFilters } from "@/features/filters/discovery/filters.store";
import { SECTION_NAV_CHIP_HEIGHT, SECTION_NAV_CHIP_HORIZONTAL_PADDING } from "@/components/ui/sectionChipStyles";

export type HomeQuickChip = { label: string; href: string; occasionSlug?: string };

/** Navigational chips: open a filtered catalog; do not refilter the home carousel. */
export function HomeSectionQuickChips({ chips, label }: { chips: HomeQuickChip[]; label: string }) {
  const { applied } = useDiscoveryFilters();
  if (chips.length === 0) return null;
  return (
    <nav aria-label={label} className="no-scrollbar mb-[23px] flex max-w-full gap-2 overflow-x-auto overflow-y-hidden px-1 pb-1 pt-1 [scrollbar-width:none]">
      {chips.map(chip => {
        const [path, query] = chip.href.split("?");
        const params = new URLSearchParams(query ?? "");
        // Preserve only the global audience. The destination chip owns the local category/date.
        if (applied.age.length && !params.has("age")) params.set("age", applied.age.join(","));
        const href = `${path}${params.size ? `?${params.toString()}` : ""}`;
        // Same seasonal chip component as /events; only navigation differs.
        if (chip.occasionSlug) {
          return <OccasionQuickChip key={chip.href} slug={chip.occasionSlug} label={chip.label} href={href} />;
        }
        return (
          <Link key={chip.href} href={href}
            className={`inline-flex ${SECTION_NAV_CHIP_HEIGHT} ${SECTION_NAV_CHIP_HORIZONTAL_PADDING} shrink-0 items-center justify-center whitespace-nowrap rounded-full border border-border bg-background text-sm font-medium text-foreground transition-colors hover:border-primary/50 hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary`}>
            {chip.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function HomeEventsQuickChips({ citySlug, activeOccasions = [] }: {
  citySlug: string;
  activeOccasions?: Array<{ slug: string; name: string }>;
}) {
  return <HomeSectionQuickChips label="Быстрый переход к событиям" chips={[
    ...activeOccasions.map(occasion => ({
      label: occasion.name,
      href: `/${citySlug}/events?occasion=${encodeURIComponent(occasion.slug)}`,
      occasionSlug: occasion.slug,
    })),
    { label: "Сегодня", href: `/${citySlug}/events?preset=today` },
    { label: "Завтра", href: `/${citySlug}/events?preset=tomorrow` },
    { label: "На выходных", href: `/${citySlug}/events?preset=weekend` },
  ]} />;
}
