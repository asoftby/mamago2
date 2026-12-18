"use client";
import { useState } from "react";
import { BUSINESS_STATS_PERIODS, minskDateKey, type BusinessStatsSelection } from "@/lib/business/publicationAnalyticsRange";
import { StatisticsRangeCalendar } from "../shared/StatisticsRangeCalendar";

export function BusinessAnalyticsPeriod({ value, onChange }: { value: BusinessStatsSelection; onChange: (selection: BusinessStatsSelection) => void }) {
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [{today,defaultFrom}] = useState(() => { const now = new Date(); return {today:minskDateKey(now),defaultFrom:minskDateKey(new Date(now.getTime() - 6 * 86400000))}; });
  return <div className="space-y-2">
    <div className="flex flex-wrap gap-2" role="group" aria-label="Период статистики">
      {BUSINESS_STATS_PERIODS.map(item => <button key={item.id} type="button" aria-pressed={value.period === item.id}
        className={"rounded-full border px-3 py-2 text-sm font-medium " + (value.period === item.id ? "border-stone-900 bg-stone-900 text-white" : "border-stone-200 bg-white text-stone-600")}
        onClick={() => { if (item.id === "custom") setCalendarOpen(v => !v); else { setCalendarOpen(false); onChange({ period: item.id }); } }}>{item.label}</button>)}
    </div>
    {calendarOpen && <StatisticsRangeCalendar min="2000-01-01" max={today} from={value.from ?? defaultFrom} to={value.to ?? today}
      onCancel={() => setCalendarOpen(false)} onApply={(from,to) => { setCalendarOpen(false); onChange({period:"custom",from,to}); }} />}
    {value.period === "custom" && <p className="text-sm text-stone-600">{value.from} — {value.to}</p>}
    <p className="text-xs text-stone-500">Время Минска · свой период до 366 дней</p>
  </div>;
}
