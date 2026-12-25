"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChipsRow, type ChipItem } from "@/components/ui/chips-row";
import { ACTIVITY_FORMAT_OPTIONS } from "@/domain/activities/activity-format";
import { classChoiceLabel } from "@/lib/offers/classCatalog";
import { useDiscoveryFilters } from "@/features/filters/discovery/filters.store";
import type { ClassesFacets } from "@/server/discovery/classesFilters";

/** Формат, язык и направление. Показаны только варианты, по которым есть занятия. */
export function ClassesFilterChips({ facets }: { facets: ClassesFacets }) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();

  // Формат общий с окном «Фильтры» и запоминается вместе с ними, поэтому идёт через общее хранилище.
  const { applied, actions } = useDiscoveryFilters();

  const chip = (id: string, label: string, active: boolean, onClick: () => void): ChipItem => ({
    id, label, active, onClick,
    className: active
      ? "border-[#EF8759] bg-[#EF8759] text-white"
      : "border-[#E7DED9] bg-[#FFF8F4] text-neutral-800 hover:border-border-brand-soft hover:bg-brand-soft",
  });
  const toggle = (param: "lang" | "dir", value: string) => {
    const next = new URLSearchParams(searchParams.toString());
    if (next.get(param) === value) next.delete(param);
    else next.set(param, value);
    next.delete("page");
    const query = next.toString();
    router.push(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };
  // Выбранный вариант остаётся на экране, даже если занятий по нему больше нет: иначе его не снять.
  const withCurrent = (values: string[], current: string | null) =>
    current && !values.includes(current) && classChoiceLabel(current) ? [...values, current] : values;
  const choiceChips = (param: "lang" | "dir", values: string[]) => {
    const current = searchParams.get(param);
    return withCurrent(values, current).map((value) =>
      chip(`${param}-${value}`, classChoiceLabel(value) ?? value, current === value, () => toggle(param, value)));
  };

  const items = [
    ...ACTIVITY_FORMAT_OPTIONS
      .filter((option) => facets.formats.some((value) => value === option.value) || option.value === applied.format)
      .map((option) => chip(option.queryValue, option.label, option.value === applied.format, () =>
        actions.setDraft({ format: option.value === applied.format ? null : option.value }))),
    ...choiceChips("lang", facets.languages),
    ...choiceChips("dir", facets.directions),
  ];
  return items.length > 0 ? <ChipsRow items={items} layout="scroll" aria-label="Фильтры занятий" /> : null;
}
