import type { PublicationMetricCounts } from "@/lib/business/publicationMetricCounts";
import type { ActionRow } from "@/lib/business/statisticsRows";
export const BUSINESS_METRIC_LABELS = {
  impressions: "Показы", opens: "Открытия", saves: "Сохранения", planAdds: "Добавили в план", ctaClicks: "Целевые действия",
} as const;
export type BusinessMetricKey = keyof typeof BUSINESS_METRIC_LABELS;
export const BUSINESS_METRIC_KEYS = Object.keys(BUSINESS_METRIC_LABELS) as BusinessMetricKey[];
/** Цифры одним списком. Если передан actions, вместо общей суммы нажатий идут строки по видам.
 * Если передан onSelect, строка выбирает, по чему сортировать публикации. */
export function BusinessAnalyticsMetrics({ metrics, actions, active, onSelect }: {
  metrics: PublicationMetricCounts;
  actions?: ActionRow[];
  active?: string;
  onSelect?: (key: string) => void;
}) {
  const rows = [
    ...BUSINESS_METRIC_KEYS.filter(key => !actions || key !== "ctaClicks").map(key => ({ key: key as string, label: BUSINESS_METRIC_LABELS[key] as string, value: metrics[key] })),
    ...(actions ?? []).map(row => ({ key: row.action, label: row.label, value: row.value })),
  ];
  return <ul className="overflow-hidden rounded-[20px] bg-[#F6F1E9]">
    {rows.map(({ key, label, value }) => {
      const content = <>
        <span className="text-sm">{label}</span>
        <span className="text-lg font-bold tabular-nums">{value.toLocaleString("ru-RU")}</span>
      </>;
      const row = "flex min-h-12 w-full items-center justify-between gap-3 px-4 text-left " + (active === key ? "bg-[#0369A1] text-white" : "text-[#141210]");
      return <li key={key} className="border-b border-white last:border-b-0">
        {onSelect ? <button type="button" aria-pressed={active === key} onClick={() => onSelect(key)} className={row}>{content}</button> : <div className={row}>{content}</div>}
      </li>;
    })}
  </ul>;
}
