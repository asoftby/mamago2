"use client";

import { useEffect, useState } from "react";
import { useFamilyPersona } from "@/contexts/FamilyPersonaContext";
import { defaultFilters, serializeAppliedToSearchParams, useDiscoveryFilters } from "@/features/filters/discovery/filters.store";
import { pluralize } from "@/lib/formatters/pluralize";
import { MapPointIcon, SmartphoneIcon, StarIcon } from "@/components/icons/solar";
import { DiscoveryWhoFilter } from "./DiscoveryWhoFilter";
import { FILTER_SECTIONS_CLASS, FilterFooter, FilterTiles, type FilterTile } from "./FilterSheetParts";
import { PriceFilter, type PriceDistribution } from "./PriceFilter";

const FORMATS = [
  { value: "OFFLINE", label: "Офлайн", Icon: MapPointIcon },
  { value: "ONLINE", label: "Онлайн", Icon: SmartphoneIcon },
] as const;

const NO_PRICES: PriceDistribution = { max: null, maxPrice: null, minPaid: null, step: null, buckets: [] };

/** The filter window of a section of offers («Занятия», «Праздник»): who, what, price. */
export function OfferSectionFilters({ facetsPath, what, noun, formats = false, topics, onApply, onReset }: {
  /** Counts and prices for the chosen filters; carries the city and section. */
  facetsPath: string;
  what: FilterTile[];
  noun: [string, string, string];
  /** Чипы «Офлайн» и «Онлайн» (занятия). */
  formats?: boolean;
  /** «Язык» или «Направление» выбранного раздела занятий. */
  topics?: { title: string; options: readonly string[] } | null;
  onApply?: () => void;
  onReset?: () => void;
}) {
  const { applied, actions } = useDiscoveryFilters();
  const family = useFamilyPersona();
  const [facets, setFacets] = useState<{ count: number; price: PriceDistribution } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const params = serializeAppliedToSearchParams(new URLSearchParams(), applied);
      fetch(`${facetsPath}&${params}`, { signal: controller.signal })
        .then((response) => (response.ok ? response.json() : null))
        .then((data) => { if (data) setFacets(data); })
        .catch(() => { /* the button keeps «…» */ });
    }, 150);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [facetsPath, applied]);

  return (
    <div className={FILTER_SECTIONS_CLASS}>
      <div className="border-b border-[#141210]/10 py-6">
        <DiscoveryWhoFilter inline eventFacets={false} />
      </div>

      {what.length > 0 ? (
        <fieldset>
          <legend>Что</legend>
          <FilterTiles items={what} />
        </fieldset>
      ) : null}

      {formats ? (
        <fieldset>
          <legend>Формат</legend>
          <FilterTiles items={FORMATS.map(({ value, label, Icon }) => ({
            key: value, label, Icon, active: applied.format === value,
            onClick: () => actions.setDraft({ format: applied.format === value ? null : value }),
          }))} />
        </fieldset>
      ) : null}

      {topics ? (
        <fieldset>
          <legend>{topics.title}</legend>
          <FilterTiles items={topics.options.map((option) => {
            const active = applied.topics.includes(option);
            return {
              key: option, label: option, Icon: StarIcon, active,
              onClick: () => actions.setDraft({ topics: active ? applied.topics.filter((item) => item !== option) : [...applied.topics, option] }),
            };
          })} />
        </fieldset>
      ) : null}

      <PriceFilter distribution={facets?.price ?? NO_PRICES} freeAvailable value={applied} onChange={actions.setDraft} />

      <FilterFooter
        applyLabel={`Показать ${facets == null ? "…" : pluralize(facets.count, noun)}`}
        onApply={onApply}
        onReset={() => {
          family?.setSelectedPersonaIds([]);
          actions.commitFilters({ ...defaultFilters });
          onReset?.();
          onApply?.();
        }}
      />
    </div>
  );
}
