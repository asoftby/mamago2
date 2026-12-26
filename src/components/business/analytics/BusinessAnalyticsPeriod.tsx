"use client";
import { useState } from "react";
import { BUSINESS_STATS_PERIODS, minskDateKey, type BusinessStatsSelection } from "@/lib/business/publicationAnalyticsRange";
import { StatisticsRangeCalendar } from "../shared/StatisticsRangeCalendar";

export function BusinessAnalyticsPeriod({ value, onChange }: { value: BusinessStatsSelection; onChange: (selection: BusinessStatsSelection) => void }) {
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [{today,defaultFrom}] = useState(() => { const now = new Date(); return {today:minskDateKey(now),defaultFrom:minskDateKey(new Date(now.getTime() - 6 * 86400000))}; });
  return <div className="space-y-2">
    <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Период статистики">
      {BUSINESS_STATS_PERIODS.map(item => <button key={item.id} type="button" aria-pressed={value.period === item.id}
        className={"min-h-11 shrink-0 rounded-full px-4 text-[15px] font-semibold " + (value.period === item.id ? "bg-[#0369A1] text-white" : "bg-[#F6F1E9] text-[#141210]")}
        onClick={() => { if (item.id === "custom") setCalendarOpen(v => !v); else { setCalendarOpen(false); onChange({ period: item.id }); } }}>{item.label}</button>)}
    </div>
    {calendarOpen && <StatisticsRangeCalendar min="2000-01-01" max={today} from={value.from ?? defaultFrom} to={value.to ?? today}
      onCancel={() => setCalendarOpen(false)} onApply={(from,to) => { setCalendarOpen(false); onChange({period:"custom",from,to}); }} />}
    {value.period === "custom" && <p className="text-sm text-[#5C544B]">{value.from} — {value.to}</p>}
  </div>;
}
