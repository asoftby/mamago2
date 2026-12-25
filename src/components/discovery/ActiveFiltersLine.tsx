"use client";

import { useDiscoveryFilters } from "@/features/filters/discovery/filters.store";
import { useEventTaxonomy } from "@/features/filters/discovery/eventTaxonomy";

/** Что отобрано — строкой под чипами («для кого» уже в заголовке, «когда» — в чипах). */
export function ActiveFiltersLine({ city }: { city: string }) {
  const { applied } = useDiscoveryFilters();
  const { categories } = useEventTaxonomy(city);
  const { priceMin: min, priceMax: max, free } = applied;
  const price = free ? "Бесплатно"
    : min != null && max != null ? `${min}–${max} BYN`
    : max != null ? `До ${max} BYN`
    : min != null ? `От ${min} BYN` : null;
  const parts = [
    ...categories.filter((category) => applied.categories.includes(category.slug)).map((category) => category.nameRu),
    price,
  ].filter(Boolean);
  return parts.length ? <p className="text-[16px] text-[#5C544B]">{parts.join(", ")}</p> : null;
}
