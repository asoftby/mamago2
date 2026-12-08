"use client";

import { useEffect, useState } from "react";
import { ResponsiveOverlay } from "@/components/ui/responsive-overlay";
import { businessStatsSearchParams, DEFAULT_BUSINESS_STATS_SELECTION, minskDateKey, type BusinessStatsSelection } from "@/lib/business/publicationAnalyticsRange";
import type { PublicationAnalyticsDetail } from "@/lib/analytics/analyticsContentPerformanceTypes";
import type { PublicationMetricCounts } from "@/lib/business/publicationMetricCounts";
import type { PromotionPeriod } from "@/server/services/promotion/boostPerformance.service";
import { BusinessAnalyticsBookings } from "../analytics/BusinessAnalyticsBookings";
import type { PublicationBookingCounts } from "@/lib/business/publicationBookingCounts";
import { BusinessAnalyticsPeriod } from "../analytics/BusinessAnalyticsPeriod";
import { BUSINESS_METRIC_LABELS, BUSINESS_METRIC_KEYS, BusinessAnalyticsMetrics, type BusinessMetricKey } from "../analytics/BusinessAnalyticsMetrics";
import { PromotionResultsSection } from "./PromotionResultsSection";

type Detail = PublicationAnalyticsDetail & {
  bookings: PublicationBookingCounts;
  daily: Array<PublicationMetricCounts & { day: string }>;
  promotionPeriods: PromotionPeriod[];
};
type Props = {
  open: boolean; onOpenChange: (open: boolean) => void;
  title: string; entityType: "EVENT" | "OFFER" | "PLACE"; entityId: string;
  initialSelection?: BusinessStatsSelection;
};
const TYPE_LABELS = { EVENT: "Событие", OFFER: "Предложение", PLACE: "Место" };
const percent = (value: number | null) => value === null ? "—" : (value * 100).toLocaleString("ru-RU", {maximumFractionDigits: 1}) + "%";

function Details({ entityType, entityId, initialSelection }: Omit<Props, "open" | "onOpenChange">) {
  const [selection, setSelection] = useState(initialSelection ?? DEFAULT_BUSINESS_STATS_SELECTION);
  const [metric, setMetric] = useState<BusinessMetricKey>("opens");
  const [result, setResult] = useState<{key: string; data: Detail} | null>(null);
  const [failure, setFailure] = useState<{key: string; message: string} | null>(null);
  const [retry, setRetry] = useState(0);
  const query = businessStatsSearchParams(selection).toString();
  const key = entityType + ":" + entityId + "?" + query + ":" + retry;
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/business/analytics/publications/" + entityType + "/" + encodeURIComponent(entityId) + "?" + query, {credentials:"include", signal:controller.signal});
        if (!response.ok) {
          const body = await response.json().catch(() => ({}));
          throw new Error(response.status === 404 ? "Публикация не найдена" : response.status === 400 ? (body.error ?? "Проверьте даты") : "Не удалось загрузить статистику");
        }
        const data = await response.json() as Detail;
        if (!controller.signal.aborted) setResult({key,data});
      } catch (reason) {
        if (!controller.signal.aborted) setFailure({key,message: reason instanceof Error ? reason.message : "Не удалось загрузить статистику"});
      }
    }
    void load();
    return () => controller.abort();
  }, [entityType, entityId, query, key]);
  const data = result?.key === key ? result.data : null;
  const error = failure?.key === key ? failure.message : null;
  return <div className="space-y-5 p-4 sm:p-6">
    <BusinessAnalyticsPeriod value={selection} onChange={next=>{setResult(null);setFailure(null);setSelection(next);setRetry(v=>v+1)}}/>
    {error ? <div role="alert" className="rounded-xl border border-red-200 p-4 text-sm text-red-700">{error} <button type="button" onClick={() => setRetry(v=>v+1)} className="underline">Повторить</button></div>
      : !data ? <div aria-busy="true" className="animate-pulse rounded-2xl bg-stone-100 p-8 text-sm text-stone-500">Загрузка статистики…</div>
      : <>
        <p className="text-xs text-stone-500">{minskDateKey(new Date(data.range.start))} — {minskDateKey(new Date(data.range.end))}</p>
        <BusinessAnalyticsMetrics metrics={data.metrics}/>
        <section className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">Динамика</h3>
            <select aria-label="Показатель динамики" className="max-w-full rounded-lg border border-stone-200 px-2 py-1 text-sm" value={metric} onChange={e => setMetric(e.target.value as BusinessMetricKey)}>
              {BUSINESS_METRIC_KEYS.map(k => <option key={k} value={k}>{BUSINESS_METRIC_LABELS[k]}</option>)}
            </select>
          </div>
          <div className="flex h-24 items-end gap-px" role="img" aria-label={BUSINESS_METRIC_LABELS[metric] + " по дням"}>
            {data.daily.map(day => <div key={day.day} className="min-w-0 flex-1 rounded-t bg-stone-700" style={{height: (day[metric] / Math.max(1,...data.daily.map(d=>d[metric])) * 100) + "%"}} title={day.day + ": " + day[metric]}/>)}
          </div>
          <div className="flex justify-between text-xs text-stone-500"><span>{data.daily[0]?.day}</span><span>{data.daily.at(-1)?.day}</span></div>
        </section>
        <section className="space-y-2 rounded-2xl border border-stone-200 bg-white p-4">
          <h3 className="font-semibold">Эффективность</h3>
          {([["Открытия / показы",data.rates.openRate],["Сохранения / открытия",data.rates.saveRate],["В план / сохранения",data.rates.planRate],["Целевые действия / открытия",data.rates.ctaRateVsOpens]] as const).map(([label,value]) => <div key={label} className="flex justify-between gap-3 text-sm"><span className="text-stone-600">{label}</span><span className="font-medium tabular-nums">{percent(value)}</span></div>)}
          <p className="text-xs text-stone-500">Отношения количества действий, не уникальных людей. Возможны значения выше 100%.</p>
        </section>
        <section className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4">
          <h3 className="font-semibold">Целевые действия · {data.metrics.ctaClicks.toLocaleString("ru-RU")}</h3>
          {data.ctaBreakdown.length ? data.ctaBreakdown.map(row => <div key={row.action ?? ""} className="flex justify-between gap-3 text-sm"><span>{row.label}</span><span className="tabular-nums">{row.count.toLocaleString("ru-RU")}</span></div>) : <p className="text-sm text-stone-500">За выбранный период действий не было.</p>}
          <p className="text-xs text-stone-500">Нажатия на кнопки не подтверждают факт покупки, звонка или записи.</p>
        </section>
        <BusinessAnalyticsBookings bookings={data.bookings}/>
        {entityType !== "PLACE" && <details className="rounded-2xl border border-stone-200 bg-white p-4">
          <summary className="cursor-pointer font-semibold">Результаты продвижения</summary>
          <div className="mt-4"><p className="mb-3 text-xs text-stone-500">Полные периоды Boost отдельно от выбранных дат. Сравнение не доказывает причинный эффект.</p>
            <PromotionResultsSection periods={data.promotionPeriods.map(p=>({...p,startAt:new Date(p.startAt),endAt:new Date(p.endAt),measuredUntil:new Date(p.measuredUntil)}))} repeatPromotionHref="/dashboard"/>
          </div>
        </details>}
      </>}
  </div>;
}

export function PublicationStatisticsDialog({ open,onOpenChange,title,entityType,entityId,initialSelection }: Props) {
  return <ResponsiveOverlay open={open} onOpenChange={onOpenChange} a11yTitle={"Статистика: " + title} title={title}
    subtitle={"Статистика публикации · " + TYPE_LABELS[entityType]} heightMode="tall" dialogContentClassName="!max-w-4xl bg-stone-50" bodyClassName="min-h-0 overflow-y-auto overscroll-contain bg-stone-50">
    {open && <Details key={entityType+":"+entityId} title={title} entityType={entityType} entityId={entityId} initialSelection={initialSelection}/>}
  </ResponsiveOverlay>;
}
