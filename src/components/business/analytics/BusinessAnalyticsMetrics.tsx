import type { PublicationMetricCounts } from "@/lib/business/publicationMetricCounts";
export const BUSINESS_METRIC_LABELS = {
  impressions: "Показы", opens: "Открытия", saves: "Сохранения", planAdds: "Добавили в план", ctaClicks: "Целевые действия",
} as const;
export type BusinessMetricKey = keyof typeof BUSINESS_METRIC_LABELS;
export const BUSINESS_METRIC_KEYS = Object.keys(BUSINESS_METRIC_LABELS) as BusinessMetricKey[];
/** Цифры одним списком. Если передан onSelect, строка выбирает, по чему сортировать публикации. */
export function BusinessAnalyticsMetrics({ metrics, active, onSelect }: {
  metrics: PublicationMetricCounts;
  active?: BusinessMetricKey;
  onSelect?: (key: BusinessMetricKey) => void;
}) {
  return <ul className="overflow-hidden rounded-[20px] bg-[#F6F1E9]">
    {BUSINESS_METRIC_KEYS.map(key => {
      const content = <>
        <span className="text-[15px]">{BUSINESS_METRIC_LABELS[key]}</span>
        <span className="text-[20px] font-bold tabular-nums">{metrics[key].toLocaleString("ru-RU")}</span>
      </>;
      const row = "flex min-h-12 w-full items-center justify-between gap-3 px-4 text-left " + (active === key ? "bg-[#0369A1] text-white" : "text-[#141210]");
      return <li key={key} className="border-b border-white last:border-b-0">
        {onSelect ? <button type="button" aria-pressed={active === key} onClick={() => onSelect(key)} className={row}>{content}</button> : <div className={row}>{content}</div>}
      </li>;
    })}
  </ul>;
}
