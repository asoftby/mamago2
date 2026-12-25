"use client";

import { eventLandingLink, type EventLanding } from "@/lib/discovery/eventLandings";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useDiscoveryFilters } from "@/features/filters/discovery/filters.store";
import { FestiveOccasionIcon, useActiveOccasions } from "@/components/discovery/FestiveOccasion";
import { festiveChipClass, QUICK_CHIP_ROW_CLASS, quickChipClass } from "@/components/discovery/quickChips";

/** `occasionSlug` renders the animated holiday style (e.g. «Новый год»). */
export type HomeQuickChip = { label: string; href: string; occasionSlug?: string; active?: boolean };

/** Navigational chips: open a filtered catalog; do not refilter the home carousel. */
export function HomeSectionQuickChips({ chips, label }: {
  chips: HomeQuickChip[]; label: string;
}) {
  const { applied } = useDiscoveryFilters();
  if (chips.length === 0) return null;
  return (
    <nav aria-label={label} className={QUICK_CHIP_ROW_CLASS}>
      {chips.map(chip => {
        const [path, query] = chip.href.split("?");
        const params = new URLSearchParams(query ?? "");
        // Preserve only the global audience. The destination chip owns the local category/date.
        if (applied.age.length && !params.has("age")) params.set("age", applied.age.join(","));
        return (
          <Link key={chip.label} prefetch={false} aria-current={chip.active ? "page" : undefined} href={`${path}${params.size ? `?${params.toString()}` : ""}`}
            className={chip.occasionSlug ? festiveChipClass : quickChipClass(chip.active)}>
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
  const pathname = usePathname();
  const chips: HomeQuickChip[] = [
    ...occasions.map(occasion => ({
      label: occasion.name,
      href: occasion.slug === "new-year" ? eventLandingLink(citySlug, "new-year", blockedLandings) : `/${citySlug}/events?occasion=${encodeURIComponent(occasion.slug)}`,
      occasionSlug: occasion.slug,
    })),
    { label: "Сегодня", href: eventLandingLink(citySlug, "today", blockedLandings) },
    { label: "Завтра", href: eventLandingLink(citySlug, "tomorrow", blockedLandings) },
    { label: "Выходные", href: eventLandingLink(citySlug, "weekend", blockedLandings) },
  ];
  // На странице самой подборки чип выбран, повторное нажатие возвращает все события.
  return <HomeSectionQuickChips label="Быстрый переход к событиям" chips={chips.map(chip =>
    chip.href === pathname ? { ...chip, active: true, href: `/${citySlug}/events` } : chip)} />;
}
