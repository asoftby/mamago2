"use client";

import { BOOST_TONE } from "@/components/business/dashboard/dashboardPill";
import { useEffect, useState } from "react";
import { ArrowLeftIcon, BoltIcon, CalendarIcon, ChevronRightIcon, CloseIcon } from "@/components/icons/solar";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { ResponsiveOverlay } from "@/components/ui/responsive-overlay";
import { businessStatsSearchParams, DEFAULT_BUSINESS_STATS_SELECTION, minskDateKey, type BusinessStatsSelection } from "@/lib/business/publicationAnalyticsRange";
import type { PublicationAnalyticsDetail } from "@/lib/analytics/analyticsContentPerformanceTypes";
import type { PublicationMetricCounts } from "@/lib/business/publicationMetricCounts";
import type { PromotionHistoryPage } from "@/server/services/promotion/boostPerformance.service";
import { BusinessAnalyticsBookings } from "../analytics/BusinessAnalyticsBookings";
import type { PublicationAudience } from "@/server/services/business/businessPublicationAudience";
import type { PublicationBookingCounts } from "@/lib/business/publicationBookingCounts";
import { BusinessAnalyticsPeriod } from "../analytics/BusinessAnalyticsPeriod";
import { BUSINESS_METRIC_LABELS, BUSINESS_METRIC_KEYS, BusinessAnalyticsMetrics, type BusinessMetricKey } from "../analytics/BusinessAnalyticsMetrics";
import { BoostPanel } from "@/components/business/promotion/BoostLauncher";
import { statisticsHint } from "@/lib/business/statisticsHint";
import { statisticsRows } from "@/lib/business/statisticsRows";
import { fetchStatistics } from "@/lib/business/statisticsCache";
import { pluralize } from "@/lib/formatters/pluralize";
import { StatisticsChart } from "./StatisticsChart";
import { StatisticsDates } from "./StatisticsDates";
import { PromotionResultsSection } from "./PromotionResultsSection";

type Detail = PublicationAnalyticsDetail & {
  bookings: PublicationBookingCounts;
  daily: Array<PublicationMetricCounts & { day: string }>;
  /** Только в кабинете бизнеса. */
  audience?: PublicationAudience;
};
type Props = {
  open: boolean; onOpenChange: (open: boolean) => void;
  title: string; entityType: "EVENT" | "OFFER" | "PLACE"; entityId: string;
  initialSelection?: BusinessStatsSelection;
  viewer?: "business" | "admin";
  fullPublicationNotice?: boolean;
};
const TYPE_LABELS = { EVENT: "Событие", OFFER: "Предложение", PLACE: "Место" };
const percent = (value: number | null) => value === null ? "—" : (value * 100).toLocaleString("ru-RU", {maximumFractionDigits: 1}) + "%";

const SHORT_PERIODS = [
  { value: "yesterday", label: "Вчера" },
  { value: "week", label: "Неделя" },
  { value: "month", label: "Месяц" },
] as const;
type ShortPeriod = (typeof SHORT_PERIODS)[number]["value"];
const shortDay = (day: string) => new Date(day).toLocaleDateString("ru-RU", { day: "numeric", month: "long", timeZone: "UTC" });

const num = (value: number) => value.toLocaleString("ru-RU");

/** Для бизнеса: главное число с графиком и три действия. Подробности видит только админка. */
function Summary({ data, promoted, onPromote }: { data: Detail; promoted: PromotionSpan[]; onPromote?: () => void }) {
  const { metrics, audience, bookings } = data;
  const before = audience?.previousOpens ?? 0;
  const change = before ? Math.round(((metrics.opens - before) / before) * 100) : 0;
  const people = audience?.visitors ?? 0;
  const today = minskDateKey(new Date());
  const hint = statisticsHint({
    days: data.daily.length, impressions: metrics.impressions, opens: metrics.opens,
    contacts: metrics.ctaClicks + bookings.requests,
    canBoost: Boolean(onPromote) && !promoted.some(p => p.from <= today && today <= p.to),
  });
  const hintButton = "flex min-h-11 shrink-0 items-center rounded-full px-5 text-sm font-semibold ";
  const context = [
    people > 0 && pluralize(people, ["человек", "человека", "человек"]),
    metrics.impressions > 0 && pluralize(metrics.impressions, ["показ", "показа", "показов"]),
  ].filter(Boolean).join(" · ");
  return <>
    <section className="rounded-[22px] bg-white p-5">
      <p className="text-sm text-[#6F675F]">Просмотры</p>
      <div className="flex items-center gap-3">
        <p className="t-page font-semibold leading-tight tabular-nums text-[#141210]">{num(metrics.opens)}</p>
        {change !== 0 && <span className="text-sm text-[#6F675F]">
          <span className={change > 0 ? "text-[#1E7A46]" : "text-[#9B1C31]"}>{change > 0 ? "+" : ""}{change}%</span> к прошлому периоду
        </span>}
      </div>
      {context && <p className="text-sm text-[#6F675F]">{context}</p>}
      {/* За один день график повторил бы крупную цифру. Новый период начинается без выбранного дня. */}
      {data.daily.length > 1 && <StatisticsChart key={data.range.start + data.range.end} daily={data.daily} promoted={promoted} />}
    </section>
    {hint && <section className="flex flex-wrap items-center gap-3 rounded-[22px] bg-white p-4 pl-5">
      <p className="min-w-[12rem] flex-1 text-sm text-[#141210]">{hint.text}</p>
      {hint.action === "boost"
        ? <button type="button" onClick={onPromote} className={hintButton + BOOST_TONE}>Продвигать</button>
        : <a href={`/business/${data.entityType.toLowerCase()}s/${encodeURIComponent(data.entityId)}/edit`} className={hintButton + "bg-[#F6F1E9] text-[#141210]"}>Редактировать</a>}
    </section>}
    <dl className="divide-y divide-[#ECE6DD] rounded-[22px] bg-white px-5">
      {statisticsRows(metrics, bookings.requests, data.ctaBreakdown).map(({ label, value }) => (
        <div key={label} className="flex items-center justify-between gap-3 py-3.5">
          <dt className="text-sm text-[#141210]">{label}</dt>
          <dd className="text-lg font-semibold tabular-nums text-[#141210]">{num(value)}</dd>
        </div>
      ))}
    </dl>
  </>;
}

type View = "dates" | "boost" | null;
/** Дни продвижения (по Минску), включительно. */
type PromotionSpan = { from: string; to: string };

/** Mounted for the lifetime of this dialog, independent of date filters. */
function PromotionHistory({ entityType, entityId, viewer, version = 0, onPromote, onSpans }: { entityType: "EVENT" | "OFFER"; entityId: string; viewer: "business" | "admin"; version?: number; onPromote?: () => void; onSpans?: (spans: PromotionSpan[]) => void }) {
  // Бизнесу блок показан всегда и грузится сразу; в админке — по раскрытию.
  const [started, setStarted] = useState(viewer === "business");
  const [cursors, setCursors] = useState<Array<string | null>>([null]);
  const [retry, setRetry] = useState(0);
  const cursor = cursors.at(-1) ?? null;
  const key = `${cursor ?? "first"}:${retry}:${version}`;
  const [result, setResult] = useState<{ key: string; data: PromotionHistoryPage } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!started) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ section: "boost" });
    if (cursor) params.set("cursor", cursor);
    async function load() {
      try {
        const url = `/api/${viewer}/analytics/publications/${entityType}/${encodeURIComponent(entityId)}?${params}`;
        const response = await fetchStatistics(url, { signal: controller.signal, reuse: viewer === "business" });
        if (!response.ok) throw new Error("Не удалось загрузить результаты продвижения");
        const data = response.body as PromotionHistoryPage;
        if (controller.signal.aborted) return;
        setResult({ key, data });
        // График берёт дни из тех же данных, отдельного запроса нет.
        if (!cursor) onSpans?.(data.periods.map(p => ({ from: minskDateKey(new Date(p.startAt)), to: minskDateKey(new Date(new Date(p.endAt).getTime() - 1)) })));
      } catch {
        if (!controller.signal.aborted) setError(key);
      }
    }
    void load();
    return () => controller.abort();
  }, [started, cursor, entityType, entityId, key, viewer, onSpans]);
  const page = result?.key === key ? result.data : null;
  const heading = <>
    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand/10"><BoltIcon className="h-6 w-6 text-brand" /></span>
    <span className="min-w-0 flex-1">
      <span className="block text-base font-semibold text-[#141210]">Результаты продвижения</span>
      <span className="block text-sm leading-snug text-[#6F675F]">Тут будет видна разница между обычным размещением и продвижением</span>
    </span>
  </>;
  const content = (
    <div className="mt-4 space-y-3">
      {started && (error === key ? <div role="alert" className="text-sm text-red-700">Не удалось загрузить результаты продвижения. <button type="button" className="underline" onClick={() => setRetry(v => v + 1)}>Повторить</button></div>
        : !page ? <p aria-busy="true" className="text-sm text-[#6F675F]">Загрузка…</p>
        : <>
          <PromotionResultsSection periods={page.periods.map(p => ({ ...p, startAt: new Date(p.startAt), endAt: new Date(p.endAt), measuredUntil: new Date(p.measuredUntil) }))} repeatPromotionHref={viewer === "business" ? "/dashboard" : undefined} startIndex={(cursors.length - 1) * page.pageSize} hideHeading
            emptyAction={onPromote && <button type="button" onClick={onPromote} className={`mt-4 h-12 w-full rounded-full text-base font-semibold ${BOOST_TONE}`}>Продвигать</button>}/>
          {(cursors.length > 1 || page.nextCursor) && <div className="flex justify-between gap-3 text-sm">
            <button type="button" className="underline disabled:opacity-40" disabled={cursors.length === 1} onClick={() => setCursors(prev => prev.slice(0, -1))}>Новее</button>
            <button type="button" className="underline disabled:opacity-40" disabled={!page.nextCursor} onClick={() => { if (page.nextCursor) setCursors(prev => [...prev, page.nextCursor]); }}>Старше</button>
          </div>}
        </>)}
    </div>
  );
  const frame = "rounded-[22px] border-2 border-brand bg-white p-4";
  if (viewer === "business") return <section className={frame}>
    <div className="flex items-center gap-3">{heading}</div>
    {content}
  </section>;
  return <details className={"group " + frame} onToggle={event => { if (event.currentTarget.open) setStarted(true); }}>
    <summary className="flex cursor-pointer list-none items-center gap-3 rounded-[14px] outline-none focus-visible:ring-2 focus-visible:ring-brand [&::-webkit-details-marker]:hidden">
      {heading}
      <ChevronRightIcon className="h-5 w-5 shrink-0 text-[#6F675F] transition-transform group-open:rotate-90" />
    </summary>
    {content}
  </details>;
}

function Details({ title, entityType, entityId, initialSelection, viewer = "business", fullPublicationNotice, view, setView }: Omit<Props, "open" | "onOpenChange"> & { view: View; setView: (value: View) => void }) {
  const [boosted, setBoosted] = useState(0);
  const [promoted, setPromoted] = useState<PromotionSpan[]>([]);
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
        const url = "/api/" + viewer + "/analytics/publications/" + entityType + "/" + encodeURIComponent(entityId) + "?" + query;
        const response = await fetchStatistics(url, { signal: controller.signal, reuse: viewer === "business" });
        if (!response.ok) {
          const body = response.body as { error?: string } | null;
          throw new Error(response.status === 404 ? "Публикация не найдена" : response.status === 400 ? (body?.error ?? "Проверьте даты") : "Не удалось загрузить статистику");
        }
        const data = response.body as Detail;
        if (!controller.signal.aborted) setResult({key,data});
      } catch (reason) {
        if (!controller.signal.aborted) setFailure({key,message: reason instanceof Error ? reason.message : "Не удалось загрузить статистику"});
      }
    }
    void load();
    return () => controller.abort();
  }, [entityType, entityId, query, key, viewer]);
  const data = result?.key === key ? result.data : null;
  const error = failure?.key === key ? failure.message : null;
  const retryButton = <button type="button" onClick={() => setRetry(v=>v+1)} className="underline">Повторить</button>;
  const select = (next: BusinessStatsSelection) => { setResult(null); setFailure(null); setSelection(next); setRetry(v=>v+1); };
  const custom = selection.period === "custom";
  // Пока выбирают даты, статистика скрыта, а не размонтирована: назад возвращаемся без перезагрузки.
  if (viewer === "business") return <>
    {view === "dates" && <StatisticsDates from={selection.from} to={selection.to} onApply={(from, to) => { select({ period: "custom", from, to }); setView(null); }} />}
    {view === "boost" && entityType !== "PLACE" && <div className="animate-in slide-in-from-right space-y-4 p-4 duration-300 motion-reduce:animate-none sm:p-6">
      <BoostPanel target={{ id: entityId, publicationType: entityType }} onBought={() => setBoosted(v => v + 1)} />
    </div>}
    <div hidden={view !== null} className="space-y-4 p-4 sm:p-6">
      <div className="flex items-center gap-2">
        <SegmentedControl aria-label="Период статистики" className="min-w-0 flex-1" options={SHORT_PERIODS} value={selection.period as ShortPeriod} onChange={period => select({ period })} />
        <button type="button" aria-label="Выбрать даты" aria-pressed={custom} onClick={() => setView("dates")}
          className={"flex h-14 w-14 shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-brand " + (custom ? "bg-brand text-white" : "bg-[#F6F1E9] text-[#141210]")}>
          <CalendarIcon className="h-6 w-6" />
        </button>
      </div>
      {custom && selection.from && <div className="flex justify-center">
        <button type="button" aria-label="Сбросить даты" onClick={() => select(DEFAULT_BUSINESS_STATS_SELECTION)}
          className="flex h-10 items-center gap-2 rounded-full bg-[#141210] pl-4 pr-3 text-sm font-semibold text-white outline-none focus-visible:ring-2 focus-visible:ring-brand">
          {shortDay(selection.from)}{selection.to !== selection.from && " – " + shortDay(selection.to!)} <CloseIcon className="h-4 w-4" />
        </button>
      </div>}
      {error ? <div role="alert" className="rounded-[18px] border border-red-200 p-4 text-sm text-red-700">{error} {retryButton}</div>
        : !data ? <div aria-busy="true" className="animate-pulse rounded-[22px] bg-[#F6F1E9] p-8 text-sm text-[#6F675F]">Загрузка статистики…</div>
        : <Summary data={data} promoted={promoted} onPromote={entityType === "PLACE" ? undefined : () => setView("boost")} />}
      {entityType !== "PLACE" && <PromotionHistory entityType={entityType} entityId={entityId} viewer={viewer} version={boosted} onSpans={setPromoted} onPromote={() => setView("boost")}/>}
    </div>
  </>;
  return <div className="space-y-5 p-4 sm:p-6">
    {fullPublicationNotice && <p className="text-xs text-[#6F675F]">Полная статистика публикации: фильтры по городу, сегменту, возрасту и направлению из списка не применяются.</p>}
    <BusinessAnalyticsPeriod value={selection} onChange={select}/>
    {error ? <div role="alert" className="rounded-[18px] border border-red-200 p-4 text-sm text-red-700">{error} <button type="button" onClick={() => setRetry(v=>v+1)} className="underline">Повторить</button></div>
      : !data ? <div aria-busy="true" className="animate-pulse rounded-[22px] bg-[#F6F1E9] p-8 text-sm text-[#6F675F]">Загрузка статистики…</div>
      : <>
        <p className="text-xs text-[#6F675F]">{minskDateKey(new Date(data.range.start))} — {minskDateKey(new Date(data.range.end))}</p>
        <BusinessAnalyticsMetrics metrics={data.metrics}/>
        <section className="space-y-3 rounded-[22px] border border-[#ECE6DD] bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">Динамика</h3>
            <select aria-label="Показатель динамики" className="max-w-full rounded-[14px] border border-[#ECE6DD] px-2 py-1 text-sm" value={metric} onChange={e => setMetric(e.target.value as BusinessMetricKey)}>
              {BUSINESS_METRIC_KEYS.map(k => <option key={k} value={k}>{BUSINESS_METRIC_LABELS[k]}</option>)}
            </select>
          </div>
          <div className="flex h-24 items-end gap-px" role="img" aria-label={BUSINESS_METRIC_LABELS[metric] + " по дням"}>
            {data.daily.map(day => <div key={day.day} className="min-w-0 flex-1 rounded-t bg-stone-700" style={{height: (day[metric] / Math.max(1,...data.daily.map(d=>d[metric])) * 100) + "%"}} title={day.day + ": " + day[metric]}/>)}
          </div>
          <div className="flex justify-between text-xs text-[#6F675F]"><span>{data.daily[0]?.day}</span><span>{data.daily.at(-1)?.day}</span></div>
        </section>
        <section className="space-y-2 rounded-[22px] border border-[#ECE6DD] bg-white p-4">
          <h3 className="font-semibold">Эффективность</h3>
          {([["Открытия / показы",data.rates.openRate],["Сохранения / открытия",data.rates.saveRate],["В план / сохранения",data.rates.planRate],["Целевые действия / открытия",data.rates.ctaRateVsOpens]] as const).map(([label,value]) => <div key={label} className="flex justify-between gap-3 text-sm"><span className="text-[#5C544B]">{label}</span><span className="font-medium tabular-nums">{percent(value)}</span></div>)}
          <p className="text-xs text-[#6F675F]">Отношения количества действий, не уникальных людей. Возможны значения выше 100%.</p>
        </section>
        <section className="space-y-3 rounded-[22px] border border-[#ECE6DD] bg-white p-4">
          <h3 className="font-semibold">Целевые действия · {data.metrics.ctaClicks.toLocaleString("ru-RU")}</h3>
          {data.ctaBreakdown.length ? data.ctaBreakdown.map(row => <div key={row.action ?? ""} className="flex justify-between gap-3 text-sm"><span>{row.label}</span><span className="tabular-nums">{row.count.toLocaleString("ru-RU")}</span></div>) : <p className="text-sm text-[#6F675F]">За выбранный период действий не было.</p>}
          <p className="text-xs text-[#6F675F]">Нажатия на кнопки не подтверждают факт покупки, звонка или записи.</p>
        </section>
        <BusinessAnalyticsBookings bookings={data.bookings}/>
      </>}
    {entityType !== "PLACE" && <PromotionHistory entityType={entityType} entityId={entityId} viewer={viewer}/>}
  </div>;
}

export function PublicationStatisticsDialog({ open,onOpenChange,title,entityType,entityId,initialSelection,viewer = "business",fullPublicationNotice }: Props) {
  const [view, setView] = useState<View>(null);
  const change = (next: boolean) => { setView(null); onOpenChange(next); };
  return <ResponsiveOverlay open={open} onOpenChange={change} a11yTitle={"Статистика: " + title}
    title={view ? <span className="flex items-center gap-2">
      <button type="button" aria-label="Назад" onClick={() => setView(null)} className="-ml-1 flex h-9 w-9 items-center justify-center rounded-full bg-[#F6F1E9]"><ArrowLeftIcon className="h-5 w-5" /></button>{view === "dates" ? "Даты" : "Продвижение"}
    </span> : title}
    subtitle={view ? undefined : "Статистика публикации · " + TYPE_LABELS[entityType]} heightMode="tall" dialogContentClassName="!max-w-4xl bg-[#FBF8F4]" bodyClassName="min-h-0 overflow-y-auto overscroll-contain bg-[#FBF8F4]">
    {open && <Details key={entityType+":"+entityId} title={title} entityType={entityType} entityId={entityId} initialSelection={initialSelection} viewer={viewer} fullPublicationNotice={fullPublicationNotice} view={view} setView={setView}/>}
  </ResponsiveOverlay>;
}
