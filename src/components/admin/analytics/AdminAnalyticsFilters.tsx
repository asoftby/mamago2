"use client";

import { AdminFilters } from "@/components/admin/AdminFilters";

import {
  FilterSelect,
  type FilterSelectOption,
} from "@/components/ui/filter-select";
import type { AnalyticsOverviewFilters } from "@/lib/analytics/adminOverviewTypes";
import { SEGMENT_KEYS, segmentTitle } from "@/lib/analytics/segmentCatalog";

const DATE_RANGE_OPTIONS: FilterSelectOption[] = [
  { value: "today", label: "Сегодня" },
  { value: "7d", label: "7 дней" },
  { value: "30d", label: "30 дней" },
  { value: "90d", label: "90 дней" },
  { value: "1y", label: "Год" },
];

const ENTITY_OPTIONS: FilterSelectOption[] = [
  { value: "all", label: "Все" },
  { value: "event", label: "События" },
  { value: "place", label: "Места" },
  { value: "offer", label: "Предложения" },
  { value: "route", label: "Маршруты" },
  { value: "article", label: "Статьи" },
];

const VERTICAL_OPTIONS: FilterSelectOption[] = [
  { value: "all", label: "Все" },
  { value: "city", label: "Город" },
  { value: "travel", label: "Путешествия" },
  { value: "birthday", label: "Праздники" },
  { value: "education", label: "Занятия" },
  { value: "weekend", label: "Выходные" },
  { value: "seasonal", label: "Сезонное" },
];

const SEGMENT_OPTIONS: FilterSelectOption[] = SEGMENT_KEYS.map((k) => ({
  value: k,
  label: segmentTitle(k),
}));

const CHILD_AGE_OPTIONS: FilterSelectOption[] = [
  { value: "0-3", label: "0–3" },
  { value: "3-6", label: "3–6" },
  { value: "6-10", label: "6–10" },
  { value: "10+", label: "10+" },
];

type AdminAnalyticsFiltersProps = {
  value: AnalyticsOverviewFilters;
  cityOptions: FilterSelectOption[];
  onChange: (next: AnalyticsOverviewFilters) => void;
};

/**
 * Панель фильтров аналитики (controlled; данные запрашивает родитель).
 */
export function AdminAnalyticsFilters({
  value,
  onChange,
  cityOptions,
}: AdminAnalyticsFiltersProps) {
  const patch = (partial: Partial<AnalyticsOverviewFilters>) => {
    onChange({ ...value, ...partial });
  };

  return (
    <AdminFilters>
<div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
      <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-end">
        <div className="w-full min-w-0 md:flex-1 md:min-w-[140px] lg:max-w-[180px]">
          <label className="mb-1 block text-sm font-medium text-gray-700">
            Период
          </label>
          <FilterSelect
            value={value.dateRange}
            options={DATE_RANGE_OPTIONS}
            onChange={(dateRange) => patch({ dateRange: dateRange as AnalyticsOverviewFilters["dateRange"] })}
          />
        </div>

        <div className="w-full min-w-0 md:flex-1 md:min-w-[140px] lg:max-w-[180px]">
          <label className="mb-1 block text-sm font-medium text-gray-700">
            Тип публикации
          </label>
          <FilterSelect
            value={value.entity}
            options={ENTITY_OPTIONS}
            onChange={(entity) => patch({ entity })}
          />
        </div>

        <div className="w-full min-w-0 md:flex-1 md:min-w-[160px] lg:max-w-[200px]">
          <label className="mb-1 block text-sm font-medium text-gray-700">
            Раздел
          </label>
          <FilterSelect
            value={value.vertical}
            options={VERTICAL_OPTIONS}
            onChange={(vertical) => patch({ vertical })}
          />
        </div>

        <div className="w-full min-w-0 md:flex-1 md:min-w-[140px] lg:max-w-[180px]">
          <label className="mb-1 block text-sm font-medium text-gray-700">
            Город
          </label>
          <FilterSelect
            value={value.city}
            placeholder="Все города"
            options={cityOptions}
            onChange={(city) => patch({ city })}
          />
        </div>

        <div className="w-full min-w-0 md:flex-1 md:min-w-[140px] lg:max-w-[200px]">
          <label className="mb-1 block text-sm font-medium text-gray-700">
            Сегмент
          </label>
          <FilterSelect
            value={value.segment}
            placeholder="Все сегменты"
            options={SEGMENT_OPTIONS}
            onChange={(segment) => patch({ segment })}
          />
        </div>

        <div className="w-full min-w-0 md:flex-1 md:min-w-[140px] lg:max-w-[180px]">
          <label className="mb-1 block text-sm font-medium text-gray-700">
            Возраст ребёнка
          </label>
          <FilterSelect
            value={value.childAgeBand}
            placeholder="Любой возраст"
            options={CHILD_AGE_OPTIONS}
            onChange={(childAgeBand) => patch({ childAgeBand })}
          />
        </div>
      </div>
    </div>
</AdminFilters>
  );
}
