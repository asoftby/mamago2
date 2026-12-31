"use client";

import { useState, useRef, useEffect } from "react";
import { cn } from "@/lib/utils";
import { ChevronDownIcon } from "@/components/icons/solar";
import { Calendar } from "@/components/ui/calendar";
import type { DashboardPeriod } from "@/server/services/business/businessWorkspace.service";

const PERIODS: { value: DashboardPeriod; label: string }[] = [
  { value: "today",     label: "Сегодня"  },
  { value: "yesterday", label: "Вчера"    },
  { value: "week",      label: "Неделя"   },
  { value: "month",     label: "Месяц"    },
  { value: "quarter",   label: "Квартал"  },
];

function formatShortDate(d: Date) {
  return d.toLocaleDateString("ru-RU", { day: "numeric", month: "short" });
}

/** Выбранный чип виден и тогда, когда он в конце строки; страницу по вертикали не двигаем. */
function reveal(chip: HTMLButtonElement | null) {
  const row = chip?.parentElement;
  if (row) row.scrollLeft = chip.offsetLeft + chip.offsetWidth - row.clientWidth + 16;
}

const BUSINESS_ACCENT = "bg-[#0369A1] text-white";

function CustomRangePicker({
  accent,
  onApply,
  onClose,
}: {
  accent: string;
  onApply: (from: Date, to: Date) => void;
  onClose: () => void;
}) {
  const [from, setFrom] = useState<Date | null>(null);
  const [to, setTo] = useState<Date | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handler(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    }
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [onClose]);

  function handleDayClick(date: Date | null) {
    if (!date) return;
    if (!from || (from && to)) { setFrom(date); setTo(null); }
    else { if (date < from) { setTo(from); setFrom(date); } else { setTo(date); } }
  }

  const canApply = from && to;

  return (
    <div
      ref={ref}
      className="absolute left-0 top-full z-50 mt-2 w-[min(320px,calc(100vw-2rem))] rounded-[22px] border border-[#ECE6DD] bg-white p-4 shadow-xl sm:w-[624px]"
    >
      <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-[#8B837A]">
        Выберите период
      </p>
      <Calendar
        size="compact"
        disablePast={false}
        value={from}
        onChange={handleDayClick}
        rangeStart={from}
        rangeEnd={to ?? undefined}
        numberOfMonths={2}
        collapseToOneMonthOnMobile
      />
      <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#ECE6DD] pt-3">
        <p className="text-xs text-[#8B837A]">
          {from && to
            ? `${formatShortDate(from)} — ${formatShortDate(to)}`
            : from ? `С ${formatShortDate(from)} — выберите конец` : "Выберите начало периода"}
        </p>
        <button
          type="button"
          disabled={!canApply}
          onClick={() => canApply && onApply(from!, to!)}
          className={cn(
            "rounded-[18px] px-3 py-1.5 text-xs font-semibold transition",
            canApply ? accent : "cursor-not-allowed bg-[#F6F1E9] text-[#8B837A]",
          )}
        >
          Применить
        </button>
      </div>
    </div>
  );
}

interface DashboardPeriodSwitcherProps<P extends string> {
  value: P | "custom";
  customLabel?: string;
  onChange: (p: P) => void;
  onCustomRange?: (from: Date, to: Date) => void;
  periods?: { value: P; label: string }[];
  customText?: string;
  /** Заливка выбранного чипа: у каждого кабинета свой цвет кнопок. */
  accent?: string;
}

export function DashboardPeriodSwitcher<P extends string = DashboardPeriod>({
  value,
  customLabel: initialLabel,
  onChange,
  onCustomRange,
  periods = PERIODS as unknown as { value: P; label: string }[],
  customText = "Период",
  accent = BUSINESS_ACCENT,
}: DashboardPeriodSwitcherProps<P>) {
  const [customLabel, setCustomLabel] = useState(initialLabel);
  const [activePeriod, setActivePeriod] = useState<P | "custom">(value);
  const [pickerOpen, setPickerOpen] = useState(false);

  function handlePreset(p: P) {
    setActivePeriod(p);
    onChange(p);
    setPickerOpen(false);
  }

  function handleCustomApply(from: Date, to: Date) {
    setActivePeriod("custom");
    setCustomLabel(`${formatShortDate(from)} — ${formatShortDate(to)}`);
    onCustomRange?.(from, to);
    setPickerOpen(false);
  }

  return (
    <div className="relative">
      {/* Окно выбора дат лежит вне строки: прокрутка его бы обрезала. */}
      <div className="no-scrollbar flex items-center gap-2 overflow-x-auto py-1 max-sm:-mx-4 max-sm:px-4">
      {periods.map((p) => (
        <button
          key={p.value}
          type="button"
          ref={activePeriod === p.value ? reveal : undefined}
          onClick={() => handlePreset(p.value)}
          className={cn(
            "h-11 shrink-0 rounded-full px-4 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-current",
            !pickerOpen && activePeriod === p.value
              ? accent
              : "bg-[#F6F1E9] text-[#141210]",
          )}
        >
          {p.label}
        </button>
      ))}

      <button
        type="button"
        ref={activePeriod === "custom" ? reveal : undefined}
        onClick={() => setPickerOpen((v) => !v)}
        className={cn(
          "inline-flex h-11 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-4 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-current",
          pickerOpen || activePeriod === "custom"
            ? accent
            : "bg-[#F6F1E9] text-[#141210]",
        )}
      >
        {activePeriod === "custom" && customLabel ? customLabel : customText}
        <ChevronDownIcon className={cn("h-3.5 w-3.5 transition-transform", pickerOpen && "rotate-180")} />
      </button>
      </div>

      {pickerOpen && (
        <CustomRangePicker
          accent={accent}
          onApply={handleCustomApply}
          onClose={() => setPickerOpen(false)}
        />
      )}
    </div>
  );
}
