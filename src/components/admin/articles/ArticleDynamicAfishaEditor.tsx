"use client";

import { useEffect, useState } from "react";
import { ChoiceSelect } from "@/components/ui/card-select";
import { Label } from "@/components/ui/label";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import type { ArticleAfishaPeriod } from "@/lib/article/articleDynamicAfishaFilters";

const PERIODS: ReadonlyArray<{ value: ArticleAfishaPeriod; label: string }> = [
  { value: "ALL", label: "Все" },
  { value: "WEEK", label: "Неделя" },
  { value: "WEEKEND", label: "Выходные" },
];

export function ArticleDynamicAfishaEditor({
  period,
  occasionSlug,
  occasions,
  citySlug,
  onChange,
}: {
  period: ArticleAfishaPeriod;
  occasionSlug?: string;
  occasions: ReadonlyArray<{ slug: string; label: string; isActive: boolean }>;
  /** Город публикации; без него блок на сайте не показывается. */
  citySlug: string | null;
  onChange: (next: { period: ArticleAfishaPeriod; occasionSlug?: string }) => void;
}) {
  const query = citySlug
    ? new URLSearchParams({ city: citySlug, period, ...(occasionSlug ? { occasion: occasionSlug } : {}) }).toString()
    : null;
  const [preview, setPreview] = useState<{ query: string; total: number | null } | null>(null);

  useEffect(() => {
    if (!query) return;
    const controller = new AbortController();
    fetch(`/api/admin/content/afisha-preview?${query}`, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((data: { total: number }) => setPreview({ query, total: data.total }))
      .catch(() => {
        if (!controller.signal.aborted) setPreview({ query, total: null });
      });
    return () => controller.abort();
  }, [query]);

  const inactive = occasions.some((occasion) => occasion.slug === occasionSlug && !occasion.isActive);
  const status = !query
    ? "Укажите город публикации: без него афиша на сайте не показывается."
    : preview?.query !== query
      ? "Считаем события…"
      : preview.total === null
        ? "Не удалось посчитать события."
        : preview.total === 0
          ? inactive ? "Повод сейчас неактивен: читатель не увидит событий." : "Сейчас подходящих событий нет."
          : `Сейчас подходит событий: ${preview.total}. В статье покажем до 8.`;
  const warn = !query || (preview?.query === query && !preview.total);

  return (
    <div className="space-y-3">
      <SegmentedControl aria-label="Период" options={PERIODS} value={period} onChange={(next) => onChange({ period: next, occasionSlug })} />
      <div className="space-y-1">
        <Label>Повод</Label>
        <ChoiceSelect
          title="Повод"
          value={occasionSlug ?? "none"}
          onChange={(value) => onChange({ period, occasionSlug: value === "none" ? undefined : value })}
          options={[
            { value: "none", label: "Без повода" },
            ...occasions.map((o) => ({ value: o.slug, label: `${o.label}${o.isActive ? "" : " (неактивен)"}` })),
            // Сохранённый раньше повод, которого нет в списке, не теряется.
            ...(occasionSlug && !occasions.some((o) => o.slug === occasionSlug) ? [{ value: occasionSlug, label: occasionSlug }] : []),
          ]}
        />
      </div>
      <p role="status" className={warn ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{status}</p>
    </div>
  );
}
