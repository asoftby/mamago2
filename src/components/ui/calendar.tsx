"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { MonthHeader } from "@/components/ui/month-header";
import { getTodayStart } from "@/lib/date/getTodayStart";
import { getLocalDateKey } from "@/lib/date/localDateKey";

export interface CalendarProps {
  value?: Date | null;
  onChange?: (date: Date | null) => void;
  className?: string;
  disabled?: boolean;
  disablePast?: boolean;
  defaultMonth?: Date;
  /** Notifies controlled calendar consumers when arrow navigation changes the displayed month. */
  onMonthChange?: (month: Date) => void;
  rangeStart?: Date | null; // For range selection
  rangeEnd?: Date | null; // For range selection
  minDate?: Date | null; // Minimum selectable date (for range end selection)
  /** Inclusive local calendar-date bounds, independent of the browser timezone. */
  dateBounds?: { from: string; to: string };
  disabledDates?: string[]; // Array of ISO date strings to disable (YYYY-MM-DD)
  mode?: 'single' | 'multiple'; // Selection mode
  selectedDates?: Date[]; // For multiple selection mode
  onMultipleChange?: (dates: Date[]) => void; // Callback for multiple selection
  /** Smaller typography and cells — use in tight popovers / wizards */
  size?: "default" | "compact";
  /** Number of consecutive months controlled by the same navigation state. */
  numberOfMonths?: 1 | 2;
  /** Keep a two-month calendar compact on small screens by hiding its second month. */
  collapseToOneMonthOnMobile?: boolean;
  /** Event counts keyed by YYYY-MM-DD; rendered as intensity dots. */
  density?: Record<string, number>;
  /** Только эти дни доступны (YYYY-MM-DD). */
  allowedDateKeys?: string[] | null;
  /** Дни с делами (YYYY-MM-DD → цвета точек): кремовый фон и точка. */
  markers?: Record<string, string[]>;
  /** Без строки с месяцем и стрелками (месяц выбирают снаружи). */
  hideHeader?: boolean;
  /** Кнопка рядом со стрелками. */
  headerAction?: React.ReactNode;
  /** Строка под названием месяца. */
  headerNote?: React.ReactNode;
}

export function Calendar({
  value,
  onChange,
  className,
  disabled = false,
  disablePast = true,
  defaultMonth,
  onMonthChange,
  rangeStart,
  rangeEnd,
  minDate,
  dateBounds,
  disabledDates = [],
  mode = 'single',
  selectedDates = [],
  onMultipleChange,
  size = "default",
  numberOfMonths = 1,
  collapseToOneMonthOnMobile = false,
  density = {},
  allowedDateKeys,
  markers = {},
  hideHeader = false,
  headerAction,
  headerNote,
}: CalendarProps) {
  const compact = size === "compact";
  const now = React.useMemo(() => new Date(), []);
  const todayStart = React.useMemo(() => getTodayStart(), []);
  
  // Use defaultMonth if provided, otherwise use value or current date
  const initialDate = defaultMonth || value || now;
  const [month, setMonth] = React.useState(initialDate.getMonth());
  const [year, setYear] = React.useState(initialDate.getFullYear());

  const formatMonthTitle = (date: Date) => {
    const title = date.toLocaleDateString("ru-RU", {
      month: "long",
      year: "numeric",
    });
    return title.charAt(0).toUpperCase() + title.slice(1);
  };

  const visibleMonths = Array.from({ length: numberOfMonths }, (_, index) =>
    new Date(year, month + index, 1)
  );

  const isPastDate = (day: number, displayMonth: number, displayYear: number): boolean => {
    if (!disablePast) return false;
    const date = new Date(displayYear, displayMonth, day);
    date.setHours(0, 0, 0, 0);
    return date < todayStart;
  };

  const isBeforeMinDate = (day: number, displayMonth: number, displayYear: number): boolean => {
    if (!minDate) return false;
    const date = new Date(displayYear, displayMonth, day);
    date.setHours(0, 0, 0, 0);
    const min = new Date(minDate);
    min.setHours(0, 0, 0, 0);
    return date <= min; // Cannot select date before or equal to minDate
  };

  const isDisabledDate = (day: number, displayMonth: number, displayYear: number): boolean => {
    const key = `${displayYear}-${String(displayMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    return Boolean(dateBounds && (key < dateBounds.from || key > dateBounds.to))
      || Boolean(allowedDateKeys?.length && !allowedDateKeys.includes(key))
      || isPastDate(day, displayMonth, displayYear)
      || isBeforeMinDate(day, displayMonth, displayYear)
      || disabledDates.includes(key);
  };

  const handleDateClick = (day: number, displayMonth: number, displayYear: number) => {
    if (disabled || isDisabledDate(day, displayMonth, displayYear)) return;
    const newDate = new Date(displayYear, displayMonth, day);
    
    if (mode === 'multiple') {
      // Toggle date in multiple selection
      const dateStr = newDate.toISOString().split('T')[0];
      const isAlreadySelected = selectedDates.some(d => {
        const dStr = d.toISOString().split('T')[0];
        return dStr === dateStr;
      });
      
      let updatedDates: Date[];
      if (isAlreadySelected) {
        updatedDates = selectedDates.filter(d => {
          const dStr = d.toISOString().split('T')[0];
          return dStr !== dateStr;
        });
      } else {
        updatedDates = [...selectedDates, newDate];
      }
      
      onMultipleChange?.(updatedDates);
    } else {
      onChange?.(newDate);
    }
  };

  const monthKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
  const prevDisabled = Boolean(dateBounds && monthKey(new Date(year, month - 1, 1)) < dateBounds.from.slice(0, 7))
    || (disablePast && monthKey(new Date(year, month - 1, 1)) < monthKey(todayStart));
  const nextDisabled = Boolean(dateBounds && monthKey(new Date(year, month + numberOfMonths, 1)) > dateBounds.to.slice(0, 7));

  const handlePrevMonth = () => {
    if (prevDisabled) return;
    onMonthChange?.(new Date(year, month - 1, 1));
    if (month === 0) {
      setMonth(11);
      setYear(year - 1);
    } else {
      setMonth(month - 1);
    }
  };

  const handleNextMonth = () => {
    if (nextDisabled) return;
    onMonthChange?.(new Date(year, month + 1, 1));
    if (month === 11) {
      setMonth(0);
      setYear(year + 1);
    } else {
      setMonth(month + 1);
    }
  };

  const isSelected = (day: number, displayMonth: number, displayYear: number) => {
    if (mode === 'multiple') {
      const date = new Date(displayYear, displayMonth, day);
      const dateStr = date.toISOString().split('T')[0];
      return selectedDates.some(d => {
        const dStr = d.toISOString().split('T')[0];
        return dStr === dateStr;
      });
    }
    
    if (!value) return false;
    return (
      day === value.getDate() &&
      displayMonth === value.getMonth() &&
      displayYear === value.getFullYear()
    );
  };
  
  const isInRange = (day: number, displayMonth: number, displayYear: number) => {
    if (!rangeStart || !rangeEnd) return false;
    const date = new Date(displayYear, displayMonth, day);
    date.setHours(0, 0, 0, 0);
    const start = new Date(rangeStart);
    start.setHours(0, 0, 0, 0);
    const end = new Date(rangeEnd);
    end.setHours(0, 0, 0, 0);
    return date >= start && date <= end;
  };
  
  const isRangeStart = (day: number, displayMonth: number, displayYear: number) => {
    if (!rangeStart) return false;
    return (
      day === rangeStart.getDate() &&
      displayMonth === rangeStart.getMonth() &&
      displayYear === rangeStart.getFullYear()
    );
  };
  
  const isRangeEnd = (day: number, displayMonth: number, displayYear: number) => {
    if (!rangeEnd) return false;
    return (
      day === rangeEnd.getDate() &&
      displayMonth === rangeEnd.getMonth() &&
      displayYear === rangeEnd.getFullYear()
    );
  };

  return (
    <div className={cn("w-full bg-white", className)}>
      <div className={cn("grid gap-6", numberOfMonths === 2 && "sm:grid-cols-2")}>
        {visibleMonths.map((visibleMonth, index) => {
          const displayMonth = visibleMonth.getMonth();
          const displayYear = visibleMonth.getFullYear();
          const startOffset = (new Date(displayYear, displayMonth, 1).getDay() + 6) % 7;
          const daysInMonth = new Date(displayYear, displayMonth + 1, 0).getDate();

          return (
            <div
              key={`${displayYear}-${displayMonth}`}
              role="group"
              aria-label={formatMonthTitle(visibleMonth)}
              className={cn(index === 1 && collapseToOneMonthOnMobile && "hidden sm:block")}
            >
              {hideHeader ? null : (
                <MonthHeader
                  title={formatMonthTitle(visibleMonth).replace(" г.", "")}
                  compact={compact}
                  onPrev={handlePrevMonth}
                  onNext={handleNextMonth}
                  prevDisabled={disabled || prevDisabled}
                  nextDisabled={disabled || nextDisabled}
                  prevLabel="Предыдущий месяц"
                  nextLabel="Следующий месяц"
                  prevClassName={cn(index > 0 && "hidden")}
                  nextClassName={cn(
                    index < numberOfMonths - 1 && !(collapseToOneMonthOnMobile && index === 0) && "hidden",
                    collapseToOneMonthOnMobile && index === 0 && numberOfMonths === 2 && "sm:hidden",
                  )}
                  note={index === 0 ? headerNote : null}
                  action={index === 0 ? headerAction : null}
                />
              )}

              <div className="grid grid-cols-7 text-center text-[13px] text-[#5C544B]">
                {["пн", "вт", "ср", "чт", "пт", "сб", "вс"].map((day) => (
                  <div key={day} className="py-1.5">{day}</div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1">
                {Array.from({ length: startOffset }).map((_, i) => (
                  <div key={`empty-${i}`} />
                ))}
                {Array.from({ length: daysInMonth }).map((_, i) => {
                  const day = i + 1;
                  const edge = isSelected(day, displayMonth, displayYear)
                    || isRangeStart(day, displayMonth, displayYear)
                    || isRangeEnd(day, displayMonth, displayYear);
                  const inRange = isInRange(day, displayMonth, displayYear);
                  const dateDisabled = isDisabledDate(day, displayMonth, displayYear);
                  const dateKey = `${displayYear}-${String(displayMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
                  const dayDensity = density[dateKey] ?? 0;
                  const dot = markers[dateKey]?.[0];

                  return (
                    <button
                      key={day}
                      type="button"
                      data-date={dateKey}
                      aria-pressed={edge}
                      aria-current={dateKey === getLocalDateKey(now) ? "date" : undefined}
                      onClick={() => handleDateClick(day, displayMonth, displayYear)}
                      disabled={disabled || dateDisabled}
                      className={cn(
                        "flex flex-col items-center justify-center gap-0.5 rounded-[14px] font-semibold leading-none text-[#141210] outline-none focus-visible:ring-2 focus-visible:ring-brand",
                        compact ? "h-9 text-[14px]" : "h-11 text-[16px]",
                        dot && "bg-[#F6F1E9]",
                        inRange && "bg-[color-mix(in_srgb,var(--brand)_18%,white)]",
                        edge && "bg-brand text-white",
                        dateDisabled && !edge && "cursor-not-allowed text-[#b3aba3]",
                      )}
                    >
                      <span>{day}</span>
                      {dot ? (
                        <span aria-hidden className="h-[5px] w-[5px] rounded-full" style={{ background: edge ? "#fff" : dot }} />
                      ) : dayDensity > 0 ? (
                        <span aria-label={`${dayDensity} событий`} className={cn("rounded-full bg-current", dayDensity > 8 ? "h-1.5 w-1.5" : dayDensity > 2 ? "h-1 w-1" : "h-0.5 w-0.5")} />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
