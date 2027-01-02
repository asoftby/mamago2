"use client";

import { useState } from "react";
import { Calendar } from "@/components/ui/calendar";
import { CalendarIcon } from "@/components/icons/solar";
import { calendarDateKey } from "@/lib/date/localDateKey";
import { cn } from "@/lib/utils";

const toDate = (key: string) => new Date(`${key}T00:00:00`);

/** Поле даты: кнопка открывает общий календарь, выбор дня его закрывает. */
export function DateField({
  value,
  onChange,
  min,
  disablePast = true,
  clearable = false,
  disabled = false,
  defaultOpen = false,
  placeholder = "Выбрать дату",
  "aria-label": ariaLabel,
  className,
}: {
  /** YYYY-MM-DD или пустая строка. */
  value: string;
  onChange: (value: string) => void;
  min?: string;
  disablePast?: boolean;
  clearable?: boolean;
  disabled?: boolean;
  defaultOpen?: boolean;
  placeholder?: string;
  "aria-label"?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const label = value
    ? toDate(value).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" }).replace(" г.", "")
    : placeholder;
  return (
    <div className={cn("w-full", className)}>
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-label={ariaLabel ? `${ariaLabel}: ${label}` : undefined}
          aria-expanded={open}
          disabled={disabled}
          onClick={() => setOpen(!open)}
          className="flex h-[52px] flex-1 items-center justify-between gap-3 rounded-[16px] bg-[#F6F1E9] px-4 text-left text-[16px] font-medium text-[#141210] disabled:opacity-50"
        >
          <span className={value ? "" : "text-[#8a8179]"}>{label}</span>
          <CalendarIcon className="h-5 w-5 shrink-0" />
        </button>
        {clearable && value && !disabled ? (
          <button type="button" onClick={() => onChange("")} className="min-h-11 px-2 text-[14px] font-medium text-[#A84A22]">Убрать</button>
        ) : null}
      </div>
      {open && !disabled ? (
        <Calendar
          className="mt-3"
          value={value ? toDate(value) : null}
          disablePast={disablePast}
          dateBounds={min ? { from: min, to: "9999-12-31" } : undefined}
          onChange={(date) => {
            if (!date) return;
            onChange(calendarDateKey(date));
            setOpen(false);
          }}
        />
      ) : null}
    </div>
  );
}
