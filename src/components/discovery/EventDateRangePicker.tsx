"use client";

import * as React from "react";
import { CalendarDays } from "@/components/icons/solar";
import { Calendar } from "@/components/ui/calendar";
import { Chip } from "@/components/ui/Chip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { useIsMobile } from "@/hooks/use-mobile";
import { dateRangeReducer, emptyDateRangeDraft } from "@/features/filters/discovery/dateRangeReducer";
import { computePresetRange, todayKeyIn } from "@/features/filters/discovery/quickFilterPresets";
import { serializeAppliedToSearchParams, type DiscoveryFilters, type WhenPreset } from "@/features/filters/discovery/filters.store";
import { addDateKeyDays } from "@/lib/stories/ranges";
import { useEventListingCitySlug, useEventListingExplore } from "@/lib/city/useEventListingCitySlug";
import { MobileOverlayResetAction } from "@/components/mobile/MobileOverlayResetAction";
import { MobileOverlayPrimaryAction } from "@/components/mobile/MobileOverlayPrimaryAction";
import { pluralize } from "@/lib/formatters/pluralize";
import { ClearableQuickFilterChip } from "./ClearableQuickFilterChip";

const toKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const fromKey = (key: string | null) => key ? new Date(`${key}T12:00:00`) : null;

export function EventDateRangePicker({ applied, onApply: commit, presetLabel }: { presetLabel?: string; applied: DiscoveryFilters; onApply: (patch: Partial<DiscoveryFilters>) => void }) {
  const mobile = useIsMobile();
  const [open, setOpen] = React.useState(false);
  const [draft, dispatch] = React.useReducer(dateRangeReducer, emptyDateRangeDraft);
  const [density, setDensity] = React.useState<Record<string, number>>({});
  const [resultCount, setResultCount] = React.useState<number | null>(null);
  const chosenPreset = React.useRef<WhenPreset>(null);
  const today = todayKeyIn(new Date());
  const city = useEventListingCitySlug();
  const explore = useEventListingExplore();

  React.useEffect(() => {
    if (!open) return;
    chosenPreset.current = applied.whenPreset;
    const range = applied.whenPreset ? computePresetRange(applied.whenPreset, today) : null;
    dispatch({ type: "hydrate", from: range?.from ?? applied.dateFrom, to: range?.to ?? applied.dateTo });
  }, [open, applied.dateFrom, applied.dateTo, applied.whenPreset, today]);
  React.useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const nonDate = { ...applied, dateFrom: null, dateTo: null, whenPreset: null };
    const params = serializeAppliedToSearchParams(new URLSearchParams(), nonDate);
    params.set("city", city); if (explore) params.set("explore", "1"); params.set("windowFrom", today); params.set("windowTo", addDateKeyDays(today, 123));
    fetch(`/api/calendar/density?${params}`, { signal: controller.signal }).then((r) => r.ok ? r.json() : {}).then(setDensity).catch(() => {});
    return () => controller.abort();
  }, [open, applied, city, explore, today]);
  React.useEffect(() => {
    if (!open || !draft.from) { setResultCount(null); return; }
    const controller = new AbortController();
    const candidate = { ...applied, whenPreset: null, dateFrom: draft.from, dateTo: draft.to };
    const params = serializeAppliedToSearchParams(new URLSearchParams(), candidate);
    params.set("city", city);
    const timer = setTimeout(() => fetch(`/api/discovery/events/count?${params}`, { signal: controller.signal }).then((r) => r.ok ? r.json() : null).then((data) => setResultCount(data?.count ?? null)).catch(() => {}), 150);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [open, draft.from, draft.to, applied, city, explore]);

  const select = (date: Date | null) => {
    if (!date) return;
    chosenPreset.current = null;
    const key = toKey(date);
    // Selecting the end of a range only updates the draft. Both a single date
    // and a range are committed exclusively by the Apply button.
    dispatch({ type: "select", date: key, today });
  };
  const applyPreset = (preset: Exclude<WhenPreset, null>) => {
    chosenPreset.current = preset;
    const range = computePresetRange(preset, today);
    dispatch({ type: "hydrate", from: range.from, to: range.to });
  };
  const onApply = (patch: Partial<DiscoveryFilters>) => {
    const preset = chosenPreset.current;
    if (patch.dateFrom && preset) {
      const range = computePresetRange(preset, today);
      if (range.from === patch.dateFrom && range.to === patch.dateTo) {
        commit({ whenPreset: preset, dateFrom: null, dateTo: null });
        return;
      }
    }
    commit(patch);
  };
  const resetDateRange = () => {
    dispatch({ type: "reset" });
    onApply({ whenPreset: null, dateFrom: null, dateTo: null });
  };
  const displayDate = (key: string) => new Intl.DateTimeFormat("ru-RU", {
    day: "numeric", month: "short",
  }).format(new Date(`${key}T12:00:00`)).replace(".", "");
  const hasDateRange = Boolean(applied.whenPreset || applied.dateFrom || applied.dateTo);
  const label = presetLabel ?? (applied.dateFrom
    ? applied.dateFrom === applied.dateTo || !applied.dateTo
      ? displayDate(applied.dateFrom)
      : applied.dateFrom.slice(0, 7) === applied.dateTo.slice(0, 7)
        ? `${Number(applied.dateFrom.slice(-2))}–${displayDate(applied.dateTo)}`
        : `${displayDate(applied.dateFrom)} — ${displayDate(applied.dateTo)}`
    : applied.dateTo ? displayDate(applied.dateTo) : "Дата");
  const calendar = (months: 1 | 2, defaultMonth?: Date) => (
    <Calendar value={fromKey(draft.from)} rangeStart={fromKey(draft.from)} rangeEnd={fromKey(draft.to)} onChange={select} disablePast numberOfMonths={months} defaultMonth={defaultMonth} size="compact" density={density} />
  );
  const trigger = (
    <Chip
      active={hasDateRange}
      className={`h-11 shrink-0 gap-2 px-5 ${hasDateRange ? "rounded-r-none pr-3" : ""}`}
    >
      <CalendarDays className="h-4 w-4" />
      {label}
    </Chip>
  );
  const clearDateRange = () => {
    resetDateRange();
    setOpen(false);
  };

  if (!mobile) return (
    <Popover open={open} onOpenChange={setOpen}>
      <ClearableQuickFilterChip active={hasDateRange} clearLabel="Сбросить выбранные даты" onClear={clearDateRange}>
        <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      </ClearableQuickFilterChip>
      <PopoverContent align="start" className="w-[650px] p-5">{calendar(2)}<div className="mt-3 flex items-center justify-between gap-4"><MobileOverlayResetAction disabled={!draft.from} onClick={resetDateRange} /><Button size="sm" disabled={!draft.from} onClick={() => { onApply({ whenPreset: null, dateFrom: draft.from, dateTo: draft.to }); setOpen(false); }}>Применить</Button></div></PopoverContent>
    </Popover>
  );

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <ClearableQuickFilterChip active={hasDateRange} clearLabel="Сбросить выбранные даты" onClear={clearDateRange}>
        <SheetTrigger asChild>{trigger}</SheetTrigger>
      </ClearableQuickFilterChip>
      <SheetContent side="bottom" className="flex h-[92dvh] flex-col gap-0 rounded-t-3xl bg-white p-0">
        <div className="sticky top-0 z-10 border-b bg-white px-5 py-4"><SheetTitle>Выберите даты</SheetTitle><div className="mt-1 text-sm text-muted-foreground">{draft.from ? `${draft.from}${draft.to && draft.to !== draft.from ? ` — ${draft.to}` : ""}` : "Диапазон не выбран"}</div></div>
        <div className="flex gap-2 overflow-x-auto px-4 py-3">{(["TODAY", "TOMORROW", "WEEKEND"] as const).map((p) => <Chip key={p} onClick={() => applyPreset(p)}>{p === "TODAY" ? "Сегодня" : p === "TOMORROW" ? "Завтра" : "Выходные"}</Chip>)}</div>
        <div className="flex-1 space-y-8 overflow-y-auto px-4 pb-28">{Array.from({ length: 4 }, (_, i) => <div key={i}>{calendar(1, new Date(new Date().getFullYear(), new Date().getMonth() + i, 1))}</div>)}</div>
        <div className="sticky bottom-0 border-t bg-white p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]"><div className="flex items-center gap-3"><MobileOverlayResetAction disabled={!draft.from} onClick={resetDateRange} /><div className="min-w-0 flex-1" /><MobileOverlayPrimaryAction disabled={!draft.from} onClick={() => { onApply({ whenPreset: null, dateFrom: draft.from, dateTo: draft.to }); setOpen(false); }}>Показать {resultCount == null ? "…" : pluralize(resultCount, ["событие", "события", "событий"])}</MobileOverlayPrimaryAction></div></div>
      </SheetContent>
    </Sheet>
  );
}
