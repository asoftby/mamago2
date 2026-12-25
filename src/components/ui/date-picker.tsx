"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { FilterSelect } from "@/components/ui/filter-select";
import { Calendar } from "@/components/ui/calendar";

export interface DatePickerProps {
  value?: Date | null;
  onDateChange?: (date: Date | null) => void;
  className?: string;
  disabled?: boolean;
  disablePast?: boolean;
  /** Ограничить выбор только этими датами (YYYY-MM-DD). */
  allowedDateKeys?: string[] | null;
  placeholder?: string;
  showAge?: boolean; // New prop to show age calculation
}

/** Future-only pickers look ahead (a date next January must be reachable); birth dates look back. */
export function datePickerYears(currentYear: number, disablePast: boolean, selectedYear?: number): number[] {
  const years = disablePast
    ? [currentYear, currentYear + 1, currentYear + 2]
    : Array.from({ length: 26 }, (_, index) => currentYear - index);
  if (selectedYear === undefined || years.includes(selectedYear)) return years;
  return [...years, selectedYear].sort((a, b) => (disablePast ? a - b : b - a));
}

export function DatePicker({
  value,
  onDateChange,
  className,
  disabled = false,
  disablePast = true,
  allowedDateKeys = null,
  showAge = false,
}: DatePickerProps) {
  // Age calculation functions
  const calculateAge = (birthDate: Date): number => {
    const today = new Date();
    const birth = new Date(birthDate);
    let years = today.getFullYear() - birth.getFullYear();
    const monthDiff = today.getMonth() - birth.getMonth();
    
    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) {
      years--;
    }
    
    return years;
  };

  const formatAge = (years: number): string => {
    if (years === 0) return "меньше года";
    if (years === 1) return "1 год";
    if (years >= 2 && years <= 4) return `${years} года`;
    return `${years} лет`;
  };

  const now = new Date();
  const firstAllowed = allowedDateKeys?.[0] ? new Date(`${allowedDateKeys[0]}T00:00:00`) : null;
  const [shown, setShown] = React.useState(() => value ?? firstAllowed ?? new Date());
  const years = datePickerYears(now.getFullYear(), disablePast, value?.getFullYear());

  return (
    <div className={cn("w-full", className)}>
      {showAge && value ? (
        <p className="mb-3 text-[14px] text-[#5C544B]">{formatAge(calculateAge(value))}</p>
      ) : null}
      {/* Дата рождения: год и месяц выбираются списком, будущие даты не нужны. */}
      {disablePast ? null : (
        <div className="mb-3 flex justify-center gap-2">
          <FilterSelect
            value={String(shown.getMonth())}
            options={Array.from({ length: 12 }, (_, i) => ({ value: String(i), label: new Date(2024, i, 1).toLocaleDateString("ru-RU", { month: "long" }) }))}
            onChange={(v) => setShown(new Date(shown.getFullYear(), Number(v), 1))}
            disabled={disabled}
            className="min-w-[140px]"
            selectClassName="!h-10 text-base font-medium"
            aria-label="Месяц"
          />
          <FilterSelect
            value={String(shown.getFullYear())}
            options={years.map((y) => ({ value: String(y), label: String(y) }))}
            onChange={(v) => setShown(new Date(Number(v), shown.getMonth(), 1))}
            disabled={disabled}
            className="min-w-[90px]"
            selectClassName="!h-10 text-base font-medium"
            aria-label="Год"
          />
        </div>
      )}
      <Calendar
        key={disablePast ? "future" : `${shown.getFullYear()}-${shown.getMonth()}`}
        value={value}
        onChange={onDateChange}
        onMonthChange={setShown}
        defaultMonth={shown}
        disablePast={disablePast}
        disabled={disabled}
        allowedDateKeys={allowedDateKeys}
        hideHeader={!disablePast}
      />
    </div>
  );
}
