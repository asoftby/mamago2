"use client";

import * as React from "react";
import { serializeAppliedToSearchParams, useDiscoveryFilters, getDiscoveryFilterActiveCount, defaultFilters, type DiscoveryFilters } from "@/features/filters/discovery/filters.store";
import { toggleEventCategory, useEventTaxonomy } from "@/features/filters/discovery/eventTaxonomy";
import { DiscoveryWhoFilter } from "./DiscoveryWhoFilter";
import { ToggleChip } from "./quickChips";
import { useFamilyPersona } from "@/contexts/FamilyPersonaContext";
import { pluralize } from "@/lib/formatters/pluralize";
import { useEventAvailableFacets } from "@/features/filters/discovery/useEventAvailableFacets";
import { BookIcon, BrushIcon, CinemaIcon, GalleryIcon, GamepadIcon, GiftIcon, MapPointIcon, MusicIcon, SportIcon, StarIcon, TheatreIcon } from "@/components/icons/solar";
import { EventWhenFilter } from "./EventWhenFilter";
import { filterPillClass } from "./filterStyles";
import { FILTER_SECTIONS_CLASS, FilterFooter, FilterTiles } from "./FilterSheetParts";
import { PriceFilter, type PriceDistribution } from "./PriceFilter";
export { priceThumbPercent } from "./PriceFilter";
import { ACTIVITY_FORMAT_OPTIONS } from "@/domain/activities/activity-format";
import { useEventListingExplore } from "@/lib/city/useEventListingCitySlug";

const CATEGORY_ICONS: Record<string, typeof StarIcon> = {
  theatre: TheatreIcon, cinema: CinemaIcon, workshops: BrushIcon, festivals: GiftIcon, shows: MusicIcon,
  excursions: MapPointIcon, "sports-events": SportIcon, exhibitions: GalleryIcon, "play-programs": GamepadIcon,
  classes: BookIcon, esports: GamepadIcon,
};

/** Full reset: the selected city lives in the route, not in these filters. */
export function resetEventRefinements(_filters: DiscoveryFilters): DiscoveryFilters {
  return { ...defaultFilters };
}

/** The modal now owns the same facets as the quick row and header. */
export function getEventRefinementCount(filters: DiscoveryFilters): number {
  return getDiscoveryFilterActiveCount(filters);
}

export function normalizePriceSliderValue(value: string, domainMax: number): number | null {
  const numericValue = Number(value);
  return numericValue >= domainMax ? null : numericValue;
}

export function normalizePriceMinSliderValue(value: string): number | null {
  const numericValue = Number(value);
  return numericValue <= 0 ? null : numericValue;
}

export function priceSliderValueFromPosition(clientX: number, left: number, width: number, domainMax: number, step: number): number {
  const ratio = Math.min(1, Math.max(0, (clientX - left) / width));
  return Math.min(domainMax, Math.max(0, Math.round((ratio * domainMax) / step) * step));
}

export function priceSliderValueFromKey(key: string, current: number, domainMax: number, step: number): number | undefined {
  if (key === "Home") return 0;
  if (key === "End") return domainMax;
  if (key === "ArrowLeft" || key === "ArrowDown") return Math.max(0, current - step);
  if (key === "ArrowRight" || key === "ArrowUp") return Math.min(domainMax, current + step);
  return undefined;
}

export function EventAdvancedFilters({ citySlug, onApply }: { citySlug: string; onApply?: () => void }) {
  const { applied: draft, actions } = useDiscoveryFilters();
  const family = useFamilyPersona();
  const facets = useEventAvailableFacets(draft);
  const explore = useEventListingExplore();
  const { categories, loading: taxonomyLoading } = useEventTaxonomy(citySlug);
  const [count, setCount] = React.useState<number | null>(null);
  const [distribution, setDistribution] = React.useState<PriceDistribution>({ max: null, maxPrice: null, minPaid: null, step: null, buckets: [] });
  const patch = (next: Partial<DiscoveryFilters>) => actions.setDraft(next);

  React.useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const params = serializeAppliedToSearchParams(new URLSearchParams(), draft);
      params.set("city", citySlug);
      if (explore) params.set("explore", "1");
      fetch(`/api/discovery/events/count?${params}`, { signal: controller.signal })
        .then((response) => response.ok ? response.json() : null)
        .then((data) => setCount(data?.count ?? null))
        .catch(() => {});

      params.delete("priceMin");
      params.delete("priceMax");
      params.delete("free");
      fetch(`/api/discovery/events/price-distribution?${params}`, { signal: controller.signal })
        .then((response) => response.ok ? response.json() : null)
        .then((data: PriceDistribution | null) => {
          if (!data) return;
          setDistribution(data);
        })
        .catch(() => {});
    }, 150);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [citySlug, draft, explore]);

  return (
    <div className={FILTER_SECTIONS_CLASS}>
      <fieldset>
        <legend>Когда</legend>
        <EventWhenFilter applied={draft} onChange={patch} />
      </fieldset>

      <div className="border-b border-[#141210]/10 py-6">
        <DiscoveryWhoFilter inline />
      </div>

      {facets && facets.occasionOptions.length > 0 && (
        <fieldset>
          <legend>Повод</legend>
          <div className="flex flex-wrap gap-2">
            {facets.occasionOptions.map((occasion) => (
              <ToggleChip
                key={occasion.slug}
                occasionSlug={occasion.slug}
                active={draft.occasionSlug === occasion.slug}
                onClick={() => patch({
                  occasionSlug: draft.occasionSlug === occasion.slug ? null : occasion.slug,
                })}
              >
                {occasion.name}
              </ToggleChip>
            ))}
          </div>
        </fieldset>
      )}

      {categories.some(category => !facets || facets.categories.includes(category.slug) || draft.categories.includes(category.slug)) && <fieldset>
        <legend>Что</legend>
        <FilterTiles items={categories.filter(category => !facets || facets.categories.includes(category.slug) || draft.categories.includes(category.slug)).map((category) => ({
          key: category.id,
          label: category.nameRu,
          Icon: CATEGORY_ICONS[category.slug] ?? StarIcon,
          active: draft.categories.includes(category.slug),
          onClick: () => actions.commitFilters(toggleEventCategory(draft, category.slug, categories)),
        }))} />
        {taxonomyLoading && <span className="text-sm text-muted-foreground">Загрузка…</span>}
      </fieldset>}

      {draft.categories.length > 0 && categories.some(category => draft.categories.includes(category.slug) && category.genres.some(genre => !facets || facets.genres.includes(genre.slug) || draft.genres.includes(genre.slug))) && (
        <fieldset className="space-y-4">
          <legend>Жанр</legend>
          {categories
            .filter((category) => draft.categories.includes(category.slug))
            .map((category) => (
              <div key={category.id} className="space-y-2">
                <div className="text-xs font-medium text-muted-foreground">{category.nameRu}</div>
                <div className="flex flex-wrap gap-2">
                  {category.genres.filter(genre => !facets || facets.genres.includes(genre.slug) || draft.genres.includes(genre.slug)).map((genre) => (
                    <button
                      type="button"
                      key={`${category.id}:${genre.id}`}
                      aria-pressed={draft.genres.includes(genre.slug)}
                      className={filterPillClass(draft.genres.includes(genre.slug))}
                      onClick={() => patch({
                        genres: draft.genres.includes(genre.slug)
                          ? draft.genres.filter((slug) => slug !== genre.slug)
                          : [...draft.genres, genre.slug],
                      })}
                    >
                      {genre.nameRu}
                    </button>
                  ))}
                </div>
              </div>
            ))}
        </fieldset>
      )}

      {(!facets || facets.formats.length > 0 || draft.format != null) && <fieldset>
        <legend>Формат</legend>
        <div className="flex flex-wrap gap-2">
          {ACTIVITY_FORMAT_OPTIONS.filter(option => !facets || facets.formats.includes(option.value) || draft.format === option.value).map(({ value, label }) => (
            <button
              type="button"
              key={value}
              aria-pressed={draft.format === value}
              className={filterPillClass(draft.format === value)}
              onClick={() => patch({ format: draft.format === value ? null : value })}
            >
              {label}
            </button>
          ))}
        </div>
      </fieldset>}

      <PriceFilter distribution={distribution} freeAvailable={!facets || facets.freeAvailable} value={draft} onChange={patch} />

      <FilterFooter
        applyLabel={`Показать ${count == null ? "…" : pluralize(count, ["событие", "события", "событий"])}`}
        onApply={onApply}
        onReset={() => {
          family?.setSelectedPersonaIds([]);
          actions.commitFilters(resetEventRefinements(draft));
          onApply?.();
        }}
      />
    </div>
  );
}
