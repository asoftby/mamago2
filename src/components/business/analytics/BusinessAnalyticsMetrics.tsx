import type { PublicationMetricCounts } from "@/lib/business/publicationMetricCounts";
export const BUSINESS_METRIC_LABELS = {
  impressions: "Показы", opens: "Открытия", saves: "Сохранения", planAdds: "Добавили в план", ctaClicks: "Целевые действия",
} as const;
export type BusinessMetricKey = keyof typeof BUSINESS_METRIC_LABELS;
export const BUSINESS_METRIC_KEYS = Object.keys(BUSINESS_METRIC_LABELS) as BusinessMetricKey[];
export function BusinessAnalyticsMetrics({ metrics }: { metrics: PublicationMetricCounts }) {
  return <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
    {BUSINESS_METRIC_KEYS.map(key => <div key={key} className="min-w-0 rounded-2xl border border-stone-200 bg-white p-3">
      <p className="text-xs text-stone-500">{BUSINESS_METRIC_LABELS[key]}</p>
      <p className="mt-1 break-all text-2xl font-semibold tabular-nums text-stone-950">{metrics[key].toLocaleString("ru-RU")}</p>
    </div>)}
  </div>;
}
