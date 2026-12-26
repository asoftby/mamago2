"use client";

import { useState } from "react";
import { Calendar } from "@/components/ui/calendar";
import { dateRangeReducer, type DateRangeDraft } from "@/features/filters/discovery/dateRangeReducer";
import { minskDateKey } from "@/lib/business/publicationAnalyticsRange";

const DAY_MS = 86_400_000;
const toKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const fromKey = (key: string | null) => (key ? new Date(`${key}T12:00:00`) : null);

/** Произвольный период статистики: два месяца, окно ждёт подтверждения. */
export function StatisticsDates({ from, to, onApply }: { from?: string; to?: string; onApply: (from: string, to: string) => void }) {
  const [draft, setDraft] = useState<DateRangeDraft>({ from: from ?? null, to: to ?? null, selectingEnd: false });
  // Сервер отдаёт не больше года.
  const [[today, earliest]] = useState(() => [minskDateKey(new Date()), minskDateKey(new Date(Date.now() - 364 * DAY_MS))]);
  const shown = fromKey(to ?? today)!;

  return (
    <div className="animate-in slide-in-from-right flex min-h-full shrink-0 flex-col duration-300 motion-reduce:animate-none">
      <div className="p-4 sm:p-6">
        <div className="rounded-[22px] bg-white p-3">
          <Calendar value={fromKey(draft.from)} rangeStart={fromKey(draft.from)} rangeEnd={fromKey(draft.to)}
            onChange={(date) => date && setDraft((state) => dateRangeReducer(state, { type: "select", date: toKey(date), today: earliest }))}
            disablePast={false} dateBounds={{ from: earliest, to: today }} numberOfMonths={2} size="compact"
            defaultMonth={new Date(shown.getFullYear(), shown.getMonth() - 1, 1)} />
        </div>
      </div>
      <div className="sticky bottom-0 mt-auto border-t border-[#ECE6DD] bg-white px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:px-6">
        <button type="button" disabled={!draft.from} onClick={() => onApply(draft.from!, draft.to ?? draft.from!)}
          className="h-12 w-full rounded-full bg-[#0369A1] text-[16px] font-semibold text-white disabled:opacity-40">
          Показать статистику
        </button>
      </div>
    </div>
  );
}
