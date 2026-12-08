"use client";
import { useEffect, useState } from "react";
import { BarChart3, ChevronRight } from "lucide-react";
import { BusinessChip } from "@/components/business/ui/BusinessChip";
import { BusinessEmptyState } from "@/components/business/ui/BusinessEmptyState";
import { PublicationStatisticsDialog } from "../shared/PublicationStatisticsDialog";
import { BusinessAnalyticsBookings } from "./BusinessAnalyticsBookings";
import { emptyPublicationBookingCounts, type PublicationBookingCounts } from "@/lib/business/publicationBookingCounts";
import { BusinessAnalyticsPeriod } from "./BusinessAnalyticsPeriod";
import { BUSINESS_METRIC_KEYS, BUSINESS_METRIC_LABELS, BusinessAnalyticsMetrics, type BusinessMetricKey } from "./BusinessAnalyticsMetrics";
import { businessStatsSearchParams, DEFAULT_BUSINESS_STATS_SELECTION, type BusinessStatsSelection } from "@/lib/business/publicationAnalyticsRange";
import { emptyPublicationMetricCounts, type PublicationMetricCounts } from "@/lib/business/publicationMetricCounts";
import type { BusinessPublicationRow } from "@/server/services/business/businessWorkspace.service";

const STATUS_LABELS: Record<string,string> = {PUBLISHED:"Опубликовано",DRAFT:"Черновик",PENDING:"На модерации",PENDING_UPDATE:"На модерации",NEEDS_REVISION:"Требует правок",REJECTED:"Отклонено",ARCHIVED:"В архиве",DELETED:"Снято с публикации",SCHEDULED:"Запланировано"};
const TYPE_LABELS = { EVENT: "Событие", OFFER: "Предложение", PLACE: "Место" };
const counts = (row: BusinessPublicationRow): PublicationMetricCounts => ({...row.metrics,impressions:row.metrics.views});
type ListResponse = { publications: Array<BusinessPublicationRow & {bookings:PublicationBookingCounts}>; range: {start:string;end:string} };

export function BusinessAnalyticsClient() {
  const [selection,setSelection] = useState<BusinessStatsSelection>(DEFAULT_BUSINESS_STATS_SELECTION);
  const [type,setType] = useState("all");
  const [sort,setSort] = useState<BusinessMetricKey>("ctaClicks");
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
  const rows = (data?.publications ?? []).filter(row=>type==="all" || row.entityType===type).sort((a,b)=>counts(b)[sort]-counts(a)[sort] || a.title.localeCompare(b.title,"ru"));
  const total = emptyPublicationMetricCounts();
  for (const row of rows) for (const k of BUSINESS_METRIC_KEYS) total[k]+=counts(row)[k];
  const bookings = emptyPublicationBookingCounts();
  for (const row of rows) {bookings.requests+=row.bookings.requests; bookings.confirmed+=row.bookings.confirmed; bookings.completed+=row.bookings.completed;}
  return <div className="space-y-5">
    <BusinessAnalyticsPeriod value={selection} onChange={next=>{setResult(null);setFailure(null);setSelection(next);setRetry(v=>v+1)}}/>
    <div className="flex flex-wrap items-center gap-2">
      <select aria-label="Тип публикации" className="rounded-full border border-stone-200 bg-white px-3 py-2 text-sm" value={type} onChange={e=>setType(e.target.value)}>
        <option value="all">Все публикации</option><option value="EVENT">События</option><option value="PLACE">Места</option><option value="OFFER">Предложения</option>
      </select>
      <select aria-label="Сортировка" className="rounded-full border border-stone-200 bg-white px-3 py-2 text-sm" value={sort} onChange={e=>setSort(e.target.value as BusinessMetricKey)}>
        {BUSINESS_METRIC_KEYS.map(k=><option key={k} value={k}>{BUSINESS_METRIC_LABELS[k]}</option>)}
      </select>
    </div>
    {error ? <div role="alert" className="rounded-xl border border-red-200 p-4 text-sm text-red-700">{error} <button type="button" className="underline" onClick={()=>setRetry(v=>v+1)}>Повторить</button></div>
      : !data ? <div aria-busy="true" className="animate-pulse rounded-2xl bg-stone-100 p-8 text-sm text-stone-500">Загрузка аналитики…</div>
      : <>
        <h2 className="text-lg font-semibold">Обзор</h2>
        <BusinessAnalyticsMetrics metrics={total}/>
        <BusinessAnalyticsBookings bookings={bookings}/>
        <h2 className="text-lg font-semibold">Публикации</h2>
        {!rows.length ? <BusinessEmptyState icon={<BarChart3 className="h-7 w-7"/>} title="Нет публикаций" description="Здесь появится статистика ваших публикаций."/> :
          <div className="space-y-3">{rows.map(row=><button type="button" key={row.entityType+":"+row.entityId} onClick={()=>setSelected(row)}
            className="flex w-full items-center gap-3 rounded-2xl border border-stone-200 bg-white p-4 text-left hover:border-stone-400">
            <div className="min-w-0 flex-1 space-y-2"><div className="flex flex-wrap items-center gap-2"><BusinessChip tone="muted" size="compact">{TYPE_LABELS[row.entityType]}</BusinessChip>{STATUS_LABELS[row.status] && <span className="text-xs text-stone-500">{STATUS_LABELS[row.status]}</span>}</div>
              <p className="truncate font-semibold">{row.title}</p>
              <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-stone-500">{BUSINESS_METRIC_KEYS.map(k=><span key={k}>{BUSINESS_METRIC_LABELS[k]}: <b className="tabular-nums text-stone-900">{counts(row)[k].toLocaleString("ru-RU")}</b></span>)}</div>
            </div><ChevronRight className="size-4 shrink-0 text-stone-400"/>
          </button>)}</div>}
      </>}
    {selected && <PublicationStatisticsDialog open onOpenChange={open=>{if(!open)setSelected(null)}} title={selected.title} entityType={selected.entityType} entityId={selected.entityId} initialSelection={selection}/>}
  </div>;
}
