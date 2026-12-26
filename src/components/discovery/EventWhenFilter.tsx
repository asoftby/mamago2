"use client";

import { useState } from "react";
import { Calendar } from "@/components/ui/calendar";
import { dateRangeReducer } from "@/features/filters/discovery/dateRangeReducer";
import { todayKeyIn } from "@/features/filters/discovery/quickFilterPresets";
import type { DiscoveryFilters, WhenPreset } from "@/features/filters/discovery/filters.store";
import { whenLabel } from "@/features/filters/discovery/whenLabel";
import { filterPillClass } from "./filterStyles";

const PRESETS: Array<{ value: WhenPreset; label: string }> = [
  { value: null, label: "Любой день" },
  { value: "TODAY", label: "Сегодня" },
  { value: "TOMORROW", label: "Завтра" },
  { value: "WEEKEND", label: "Выходные" },
];

const toKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const fromKey = (key: string | null) => (key ? new Date(`${key}T12:00:00`) : null);
export const hasCustomDates = (filters: DiscoveryFilters) => !filters.whenPreset && Boolean(filters.dateFrom || filters.dateTo);

/** Календарь диапазона дат: один на окно фильтров и на ряд чипов над списком. */
export function EventDateCalendar({ applied, onChange, onDone, months }: {
  applied: DiscoveryFilters; onChange: (patch: Partial<DiscoveryFilters>) => void;
  /** Диапазон выбран: встроенный календарь прячется, окно ждёт подтверждения. */
  onDone?: () => void;
  months?: 1 | 2;
}) {
  const [selectingEnd, setSelectingEnd] = useState(false);
  const custom = hasCustomDates(applied);
  const from = custom ? applied.dateFrom : null;
  const to = custom ? applied.dateTo ?? applied.dateFrom : null;

  const pick = (date: Date | null) => {
    if (!date) return;
    const next = dateRangeReducer({ from, to, selectingEnd }, { type: "select", date: toKey(date), today: todayKeyIn(new Date()) });
    setSelectingEnd(next.selectingEnd);
    onChange({ whenPreset: null, dateFrom: next.from, dateTo: next.to });
    if (!next.selectingEnd && next.from !== next.to) onDone?.();
  };

  return <Calendar value={fromKey(from)} rangeStart={fromKey(from)} rangeEnd={fromKey(to)} onChange={pick} disablePast size="compact" numberOfMonths={months} />;
}

/** «Когда» внутри окна фильтров: пресеты и календарь на месте, без второго окна поверх. */
export function EventWhenFilter({ applied, onChange }: { applied: DiscoveryFilters; onChange: (patch: Partial<DiscoveryFilters>) => void }) {
  const [open, setOpen] = useState(false);
  const custom = hasCustomDates(applied);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {PRESETS.map(({ value, label }) => {
          const on = !custom && applied.whenPreset === value;
          return (
            <button key={label} type="button" aria-pressed={on} className={filterPillClass(on)}
              onClick={() => { setOpen(false); onChange({ whenPreset: value, dateFrom: null, dateTo: null }); }}>
              {label}
            </button>
          );
        })}
        <button type="button" aria-expanded={open} aria-pressed={custom} className={filterPillClass(custom)}
          onClick={() => setOpen((value) => !value)}>
          {custom ? whenLabel(applied) : "Выбрать даты"}
        </button>
      </div>
      {open && <EventDateCalendar applied={applied} onChange={onChange} onDone={() => setOpen(false)} />}
    </div>
  );
}
