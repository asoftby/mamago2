"use client";
import { useEffect, useState } from "react";
import { ChevronRightIcon } from "@/components/icons/solar";
import { actionRows } from "@/lib/business/statisticsRows";
import { PublicationStatisticsDialog } from "../shared/PublicationStatisticsDialog";
import { BusinessAnalyticsBookings } from "./BusinessAnalyticsBookings";
import { emptyPublicationBookingCounts, type PublicationBookingCounts } from "@/lib/business/publicationBookingCounts";
import { BusinessAnalyticsPeriod } from "./BusinessAnalyticsPeriod";
import { BUSINESS_METRIC_KEYS, BUSINESS_METRIC_LABELS, BusinessAnalyticsMetrics, type BusinessMetricKey } from "./BusinessAnalyticsMetrics";
import { businessStatsSearchParams, DEFAULT_BUSINESS_STATS_SELECTION, type BusinessStatsSelection } from "@/lib/business/publicationAnalyticsRange";
import { emptyPublicationMetricCounts, type PublicationMetricCounts } from "@/lib/business/publicationMetricCounts";
import type { BusinessPublicationRow } from "@/server/services/business/businessWorkspace.service";

const STATUS_LABELS: Record<string,string> = {PUBLISHED:"Опубликовано",DRAFT:"Черновик",PENDING:"На модерации",PENDING_UPDATE:"На модерации",NEEDS_REVISION:"Требует правок",REJECTED:"Отклонено",ARCHIVED:"В архиве",DELETED:"Удалено",SCHEDULED:"Запланировано"};
const TYPE_LABELS = { EVENT: "Событие", OFFER: "Предложение", PLACE: "Место" };
const counts = (row: BusinessPublicationRow): PublicationMetricCounts => ({...row.metrics,impressions:row.metrics.views});
type ListResponse = { publications: Array<BusinessPublicationRow & {bookings:PublicationBookingCounts}>; range: {start:string;end:string}; ctaBreakdown: Array<{entityType:string;entityId:string;action:string;label:string;count:number}> };

export function BusinessAnalyticsClient() {
  const [selection,setSelection] = useState<BusinessStatsSelection>(DEFAULT_BUSINESS_STATS_SELECTION);
  const [sort,setSort] = useState("opens");
  const [result,setResult] = useState<{key:string; data:ListResponse}|null>(null);
  const [failure,setFailure] = useState<{key:string;message:string}|null>(null);
  const [retry,setRetry] = useState(0);
  const [selected,setSelected] = useState<BusinessPublicationRow|null>(null);
  const query = businessStatsSearchParams(selection).toString();
  const key = query + ":" + retry;
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const res = await fetch("/api/business/analytics/publications?" + query,{credentials:"include",signal:controller.signal});
        if (!res.ok) {
          const body = await res.json().catch(()=>({}));
          throw new Error(res.status === 400 ? (body.error ?? "Проверьте даты") : "Не удалось загрузить аналитику");
        }
        const data = await res.json() as ListResponse;
        if (!controller.signal.aborted) setResult({key,data});
      } catch (e) {
        if (!controller.signal.aborted) setFailure({key,message:e instanceof Error ? e.message : "Не удалось загрузить аналитику"});
      }
    }
    void load();
    return () => controller.abort();
  },[query,key]);
  const data = result?.key === key ? result.data : null;
  const error = failure?.key === key ? failure.message : null;
  const actions = actionRows(data?.ctaBreakdown ?? []);
  // Выбранного действия может не быть за новый период — тогда сортируем по открытиям.
  const metricKey = BUSINESS_METRIC_KEYS.find(k => k === sort);
  const active = metricKey ?? (actions.some(a => a.action === sort) ? sort : "opens");
  const sortLabel = actions.find(a => a.action === active)?.label ?? BUSINESS_METRIC_LABELS[active as BusinessMetricKey];
  const value = (row: BusinessPublicationRow) => {
    const key = BUSINESS_METRIC_KEYS.find(k => k === active);
    if (key) return counts(row)[key];
    return (data?.ctaBreakdown ?? []).reduce((sum, c) => c.action === active && c.entityType === row.entityType && c.entityId === row.entityId ? sum + c.count : sum, 0);
  };
  const rows = [...(data?.publications ?? [])].sort((a,b)=>value(b)-value(a) || a.title.localeCompare(b.title,"ru"));
  const total = emptyPublicationMetricCounts();
  for (const row of rows) for (const k of BUSINESS_METRIC_KEYS) total[k]+=counts(row)[k];
  const bookings = emptyPublicationBookingCounts();
  for (const row of rows) {bookings.requests+=row.bookings.requests; bookings.confirmed+=row.bookings.confirmed; bookings.completed+=row.bookings.completed;}
  return <div className="space-y-4">
    <BusinessAnalyticsPeriod value={selection} onChange={next=>{setResult(null);setFailure(null);setSelection(next);setRetry(v=>v+1)}}/>
    {error ? <p role="alert" className="text-sm text-[#9B1C31]">{error} <button type="button" className="min-h-11 font-semibold underline" onClick={()=>setRetry(v=>v+1)}>Повторить</button></p>
      : !data ? <p aria-busy="true" className="py-10 text-center text-sm text-[#8a8179]">Загружаем…</p>
      : <div className="grid items-start gap-4 lg:grid-cols-2 lg:gap-8">
        <div className="min-w-0 space-y-4">
        <BusinessAnalyticsMetrics metrics={total} actions={actions} active={active} onSelect={setSort}/>
        <BusinessAnalyticsBookings bookings={bookings}/>
        </div>
        <div className="min-w-0">
          <h2 className="t-section text-[#141210]">Публикации</h2>
          <p className="text-sm text-[#8a8179]">{rows.length ? `По показателю «${sortLabel}». Выберите другой среди цифр.` : "Здесь появится статистика ваших публикаций."}</p>
          <ul className="divide-y divide-[#EFE9DF]">{rows.map(row=><li key={row.entityType+":"+row.entityId}>
            <button type="button" onClick={()=>setSelected(row)} className="flex w-full items-center gap-3 py-3 text-left">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-base font-semibold text-[#141210]">{row.title}</span>
                <span className="block text-sm text-[#8a8179]">{[TYPE_LABELS[row.entityType], STATUS_LABELS[row.status]].filter(Boolean).join(" · ")}</span>
              </span>
              <span className="shrink-0 text-lg font-bold tabular-nums text-[#141210]">{value(row).toLocaleString("ru-RU")}</span>
              <ChevronRightIcon aria-hidden className="h-4 w-4 shrink-0 text-[#8a8179]"/>
            </button>
          </li>)}</ul>
        </div>
      </div>}
    {selected && <PublicationStatisticsDialog open onOpenChange={open=>{if(!open)setSelected(null)}} title={selected.title} entityType={selected.entityType} entityId={selected.entityId} initialSelection={selection}/>}
  </div>;
}
