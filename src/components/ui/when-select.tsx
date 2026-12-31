"use client";

import { Calendar } from "@/components/ui/calendar";
import * as React from "react";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { cn } from "@/lib/utils";
import { Popover, PopoverPanelContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { X, ChevronLeft, ChevronRight } from "@/components/icons/solar";
import { useIsMobile } from "@/hooks/use-mobile";
import { useHydrated } from "@/hooks/use-hydrated";
import { Button } from "@/components/ui/button";

export type RangeValue = { from: Date; to: Date };
export type WhenValue = string | Date | RangeValue | null;
type WhenSelectProps = {
  label?: string;
  value?: WhenValue;
  onChange?: (val: WhenValue) => void;
  className?: string;
  variant?: "default" | "embedded";
  uiMode?: "mobile" | "desktop";
  trigger?: React.ReactNode;
  placeholder?: string;
  disabled?: boolean;
  loading?: boolean;
  errorText?: string;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
};

// Safe date validation helper
function isValidDate(d: any): d is Date {
  return d instanceof Date && !Number.isNaN(d.getTime());
}

function ruMonthAbbr(m: number) {
  const names = ["янв.", "фев.", "мар.", "апр.", "май", "июн.", "июл.", "авг.", "сен.", "окт.", "ноя.", "дек."];
  return names[m] || "";
}

function formatDateAbbr(d: Date) {
  if (!isValidDate(d)) return "";
  return `${d.getDate()} ${ruMonthAbbr(d.getMonth())}`;
}

function formatRange(from: Date, to: Date) {
  if (!isValidDate(from) || !isValidDate(to)) return "";
  if (from.getFullYear() === to.getFullYear() && from.getMonth() === to.getMonth()) {
    return `${from.getDate()}–${to.getDate()} ${ruMonthAbbr(from.getMonth())}`;
  }
  return `${formatDateAbbr(from)} — ${formatDateAbbr(to)}`;
}

function getWeekendRange(now: Date) {
  const day = now.getDay() === 0 ? 7 : now.getDay();
  const saturday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + (6 - day));
  const sunday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + (7 - day));
  return [saturday, sunday];
}

export function WhenSelect({
  label = "Когда идем",
  value,
  onChange,
  className,
  variant = "default",
  uiMode,
  trigger,
  placeholder = "Выберите...",
  disabled = false,
  loading = false,
  errorText,
  open: openProp,
  defaultOpen,
  onOpenChange,
}: WhenSelectProps) {
  const [isClient, setIsClient] = React.useState(false);
  const hydrated = useHydrated();
  const isMobileQuery = useIsMobile();
  // Gate mobile detection until after hydration to prevent SSR/CSR mismatch
  // During SSR and first render, always use desktop variant (Popover)
  const isMobile = uiMode ? uiMode === "mobile" : (hydrated && isMobileQuery);
  const isControlled = value !== undefined;
  
  React.useEffect(() => {
    setIsClient(true);
  }, []);

  // If embedded, we ignore internal open state and render content directly
  const [openUncontrolled, setOpenUncontrolled] = React.useState(defaultOpen ?? false);
  const open = openProp ?? openUncontrolled;
  const setOpen = (v: boolean) => {
    onOpenChange?.(v);
    if (openProp === undefined) setOpenUncontrolled(v);
  };
  const [selectedState, setSelectedState] = React.useState<WhenValue>(value ?? null);
  const selected: WhenValue = isControlled ? (value ?? null) : selectedState;
  const [pendingFrom, setPendingFrom] = React.useState<Date | null>(null);
  const [pendingTo, setPendingTo] = React.useState<Date | null>(null);
  const [activePreset, setActivePreset] = React.useState<"today" | "tomorrow" | "weekend" | null>(null);

  const now = React.useMemo(() => new Date(), []);
  const today = now;
  const tomorrow = React.useMemo(() => {
    const t = new Date(now);
    t.setDate(now.getDate() + 1);
    return t;
  }, [now]);
  const [weekStart, weekEnd] = React.useMemo(() => getWeekendRange(now), [now]);

  // Sync pending with selected when opening or if embedded
  React.useEffect(() => {
    if (open || variant === "embedded") {
      if (!selected) {
        setPendingFrom(null);
        setPendingTo(null);
        setActivePreset(null);
      } else if (selected instanceof Date) {
        // Validate date before using
        if (!isValidDate(selected)) {
          setPendingFrom(null);
          setPendingTo(null);
          setActivePreset(null);
          return;
        }
        
        setPendingFrom(selected);
        setPendingTo(null);
        
        // Check if matches today/tomorrow with proper date comparison
        const todayDate = new Date(today.getFullYear(), today.getMonth(), today.getDate());
        const tomorrowDate = new Date(tomorrow.getFullYear(), tomorrow.getMonth(), tomorrow.getDate());
        
        if (selected.getTime() === todayDate.getTime()) {
          setActivePreset("today");
        } else if (selected.getTime() === tomorrowDate.getTime()) {
          setActivePreset("tomorrow");
        } else {
          setActivePreset(null);
        }
      } else if (typeof selected === 'object' && 'from' in selected) {
        // Validate range dates before using
        if (!isValidDate(selected.from) || !isValidDate(selected.to)) {
          setPendingFrom(null);
          setPendingTo(null);
          setActivePreset(null);
          return;
        }
        
        setPendingFrom(selected.from);
        setPendingTo(selected.to);
        
        // Check if matches weekend with proper date comparison
        const weekStartDate = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate());
        const weekEndDate = new Date(weekEnd.getFullYear(), weekEnd.getMonth(), weekEnd.getDate());
        
        if (selected.from.getTime() === weekStartDate.getTime() && selected.to.getTime() === weekEndDate.getTime()) {
          setActivePreset("weekend");
        } else {
          setActivePreset(null);
        }
      } else if (selected === "today") {
        setPendingFrom(today);
        setPendingTo(null);
        setActivePreset("today");
      } else if (selected === "tomorrow") {
        setPendingFrom(tomorrow);
        setPendingTo(null);
        setActivePreset("tomorrow");
      } else if (selected === "weekend") {
        setPendingFrom(weekStart);
        setPendingTo(weekEnd);
        setActivePreset("weekend");
      }
    }
  }, [open, selected, today, tomorrow, weekStart, weekEnd, variant]);

  const weekendRangeText = formatRange(weekStart, weekEnd);
  
  // For internal calendar/sheet UI, use effectiveValue (includes draft)
  const effectiveValue: WhenValue = (open || variant === "embedded")
    ? ((pendingFrom || pendingTo)
        ? (pendingFrom && pendingTo ? { from: pendingFrom, to: pendingTo } : pendingFrom)
        : selected)
    : selected;
  
  // For trigger display, ALWAYS use committed value (props.value), not draft
  const displayText = (() => {
    const displayValue = selected; // Use committed value for display
    
    if (displayValue && typeof displayValue === "object" && "from" in displayValue && "to" in displayValue) {
      // Validate range dates
      if (!isValidDate(displayValue.from) || !isValidDate(displayValue.to)) {
        return placeholder;
      }
      return formatRange(displayValue.from, displayValue.to) || placeholder;
    }
    if (displayValue instanceof Date) {
      // Validate single date
      if (!isValidDate(displayValue)) {
        return placeholder;
      }
      return formatDateAbbr(displayValue) || placeholder;
    }
    if (displayValue === "today") {
      const formatted = formatDateAbbr(today);
      return formatted ? `Сегодня • ${formatted}` : "Сегодня";
    }
    if (displayValue === "tomorrow") {
      const formatted = formatDateAbbr(tomorrow);
      return formatted ? `Завтра • ${formatted}` : "Завтра";
    }
    if (displayValue === "weekend") {
      return weekendRangeText ? `Эти выходные • ${weekendRangeText}` : "Эти выходные";
    }
    return placeholder;
  })();

  const setVal = (v: WhenValue) => {
    if (!isControlled) setSelectedState(v);
    onChange?.(v);
    // Не закрываем автоматически в embedded режиме (используется в панелях фильтров)
    if (!isMobile && variant !== "embedded") {
      setOpen(false);
    }
  };

  const handleMobilePreset = (type: "today" | "tomorrow" | "weekend") => {
    // Если пресет уже активен, отжимаем его
    if (activePreset === type) {
      setActivePreset(null);
      setPendingFrom(null);
      setPendingTo(null);
      if (variant === "embedded") {
        onChange?.(null);
      }
      return;
    }
    
    setActivePreset(type);
    if (type === "today") {
      setPendingFrom(today);
      setPendingTo(null);
    } else if (type === "tomorrow") {
      setPendingFrom(tomorrow);
      setPendingTo(null);
    } else if (type === "weekend") {
      setPendingFrom(weekStart);
      setPendingTo(weekEnd);
    }

    if (variant === "embedded") {
      onChange?.(type);
    }
  };

  const handleMobileApply = () => {
    if (pendingFrom && pendingTo) {
      const range = { from: pendingFrom, to: pendingTo };
      setVal(range);
    } else if (pendingFrom) {
      setVal(pendingFrom);
    }
    setOpen(false);
  };

  const clearAllInternal = () => {
    setPendingFrom(null);
    setPendingTo(null);
    setActivePreset(null);
  };
  const handleMobileReset = () => {
    clearAllInternal();
    setVal(null);
  };

  const handleClear = () => {
    clearAllInternal();
    setVal(null);
  };

  const handleDateClick = (d: Date) => {
    // Нормализуем дату к полуночи для корректного сравнения
    const clickedDate = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    
    // Проверяем, соответствует ли выбранная дата пресетам
    const now = new Date();
    const todayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const tomorrowDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    
    let newFrom = pendingFrom;
    let newTo = pendingTo;
    let newActivePreset: "today" | "tomorrow" | "weekend" | null = null;

    if (!pendingFrom) {
      // Первый клик - выбираем дату
      newFrom = clickedDate;
      newTo = null;
      
      // Проверяем пресеты для одиночной даты
      if (clickedDate.getTime() === todayDate.getTime()) {
        newActivePreset = "today";
      } else if (clickedDate.getTime() === tomorrowDate.getTime()) {
        newActivePreset = "tomorrow";
      }
    } else if (pendingFrom && !pendingTo) {
      // Второй клик - выбираем диапазон или новую дату
      if (clickedDate < pendingFrom) {
        newFrom = clickedDate;
        newTo = null;
        newActivePreset = null;
        
        // Проверяем пресеты для новой одиночной даты
        if (clickedDate.getTime() === todayDate.getTime()) {
          newActivePreset = "today";
        } else if (clickedDate.getTime() === tomorrowDate.getTime()) {
          newActivePreset = "tomorrow";
        }
      } else {
        newTo = clickedDate;
        
        // Проверяем, соответствует ли диапазон выходным
        const day = now.getDay() === 0 ? 7 : now.getDay();
        const saturday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + (6 - day));
        const sunday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + (7 - day));
        
        if (pendingFrom.getTime() === saturday.getTime() && clickedDate.getTime() === sunday.getTime()) {
          newActivePreset = "weekend";
        }
      }
    } else {
      // Третий клик - начинаем заново
      newFrom = clickedDate;
      newTo = null;
      newActivePreset = null;
      
      // Проверяем пресеты для новой одиночной даты
      if (clickedDate.getTime() === todayDate.getTime()) {
        newActivePreset = "today";
      } else if (clickedDate.getTime() === tomorrowDate.getTime()) {
        newActivePreset = "tomorrow";
      }
    }

    setPendingFrom(newFrom);
    setPendingTo(newTo);
    setActivePreset(newActivePreset);

    if (variant === "embedded") {
      if (newFrom && newTo) {
        onChange?.({ from: newFrom, to: newTo });
      } else if (newFrom) {
        onChange?.(newFrom);
      } else {
        onChange?.(null);
      }
    }
  };

  const triggerButton = (
    <button
      type="button"
      className={cn(
        "gap-2 whitespace-nowrap text-sm disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive shadow-xs hover:text-accent-foreground dark:bg-input/30 dark:border-input dark:hover:bg-input/50 has-[>svg]:px-3 h-auto min-h-[56px] w-full justify-between rounded-full border bg-background px-5 py-3 hover:bg-muted/30 transition-all flex items-center text-left font-normal",
        value && "border-primary bg-primary/5",
        errorText && "aria-invalid",
        className
      )}
      aria-invalid={!!errorText}
      disabled={disabled || loading}
    >
      <div className="flex flex-col gap-0.5 min-w-0 flex-1">
        <span className="text-xs text-muted-foreground font-medium truncate">{label}</span>
        <span className="text-sm truncate text-muted-foreground">{displayText}</span>
      </div>
      <div className="flex items-center gap-2 shrink-0 ml-2">
        {loading && (
          <svg className="h-4 w-4 animate-spin opacity-60" viewBox="0 0 24 24" fill="none">
            <circle cx="12" cy="12" r="10" stroke="currentColor" strokeOpacity="0.25" strokeWidth="4" />
            <path d="M22 12a10 10 0 0 1-10 10" stroke="currentColor" strokeWidth="4" />
          </svg>
        )}
        {selected && !loading && (
          <span
            role="button"
            tabIndex={0}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              handleClear();
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                e.stopPropagation();
                handleClear();
              }
            }}
            className="rounded-full p-0.5 hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
            aria-label="Сбросить"
          >
            <X className="h-4 w-4" />
          </span>
        )}
        <svg className={cn("h-4 w-4 opacity-50 transition-transform", open && "rotate-180")} viewBox="0 0 24 24" fill="none" stroke="currentColor">
          <path d="m6 9 6 6 6-6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    </button>
  );

  const renderCalendar = () => (
    <div className="pb-4">
      <Calendar
        value={isValidDate(pendingFrom) ? pendingFrom : null}
        rangeStart={pendingFrom}
        rangeEnd={pendingTo}
        onChange={(date) => date && handleDateClick(date)}
      />
    </div>
  );

  const desktopContent = (
    <div className="grid grid-cols-2 gap-4">
      <div className="space-y-3">
        <button
          className="w-full text-left border rounded-2xl px-4 py-3 hover:bg-muted/40 transition-colors"
          onClick={() => setVal("today")}
        >
          <div className="font-semibold">Сегодня</div>
          <div className="text-sm text-muted-foreground">{formatDateAbbr(today)}</div>
        </button>
        <button
          className="w-full text-left border rounded-2xl px-4 py-3 hover:bg-muted/40 transition-colors"
          onClick={() => setVal("tomorrow")}
        >
          <div className="font-semibold">Завтра</div>
          <div className="text-sm text-muted-foreground">{formatDateAbbr(tomorrow)}</div>
        </button>
        <button
          className="w-full text-left border rounded-2xl px-4 py-3 hover:bg-muted/40 transition-colors"
          onClick={() => setVal("weekend")}
        >
          <div className="font-semibold">Эти выходные</div>
          <div className="text-sm text-muted-foreground">
            {weekendRangeText}
          </div>
        </button>
      </div>
      <div className="flex flex-col gap-4">
        {renderCalendar()}
        {(pendingFrom || pendingTo) && (
          <div className="flex items-center justify-end gap-2 pt-1">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setPendingFrom(null);
                setPendingTo(null);
              }}
            >
              Сбросить
            </Button>
            <Button
              variant="default"
              size="sm"
              onClick={() => {
                if (pendingFrom && pendingTo) {
                  const range: RangeValue = { from: pendingFrom, to: pendingTo };
                  setVal(range);
                } else if (pendingFrom) {
                  setVal(pendingFrom);
                }
              }}
              disabled={!pendingFrom}
            >
              Применить
            </Button>
          </div>
        )}
      </div>
    </div>
  );

  if (variant === "embedded") {
    return (
      <div className={cn("flex flex-col gap-4 bg-white", className)}>
        {renderCalendar()}
      </div>
    );
  }

  // Render mobile variant (Sheet) only after hydration
  if (isMobile) {
    return (
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>
          {trigger || triggerButton}
        </SheetTrigger>
        <SheetContent 
          side="bottom" 
          showCloseButton={false}
          className="fixed inset-x-0 bottom-0 w-full max-h-[85vh] rounded-t-3xl border-t border-gray-200/80 bg-white shadow-2xl p-0 flex flex-col overflow-hidden gap-0"
        >
          {/* Header */}
          <div className="flex items-center justify-center border-b border-gray-200/80 bg-white p-4 relative">
            <SheetTitle>Дата</SheetTitle>
          </div>
          
          {/* Content */}
          <div className="flex-1 overflow-y-auto p-4 pb-0">
            {/* Presets Row */}
            <div className="flex gap-2 overflow-x-auto pb-4 -mx-4 px-4 scrollbar-hide shrink-0">
              <button 
                onClick={() => handleMobilePreset("today")} 
                className={cn(
                  "px-4 py-2 rounded-full border text-sm font-medium whitespace-nowrap active:scale-95 transition-transform",
                  activePreset === "today" ? "bg-primary text-primary-foreground border-primary" : "bg-background"
                )}
              >
                Сегодня
              </button>
              <button 
                onClick={() => handleMobilePreset("tomorrow")} 
                className={cn(
                  "px-4 py-2 rounded-full border text-sm font-medium whitespace-nowrap active:scale-95 transition-transform",
                  activePreset === "tomorrow" ? "bg-primary text-primary-foreground border-primary" : "bg-white"
                )}
              >
                Завтра
              </button>
              <button 
                onClick={() => handleMobilePreset("weekend")} 
                className={cn(
                  "px-4 py-2 rounded-full border text-sm font-medium whitespace-nowrap active:scale-95 transition-transform",
                  activePreset === "weekend" ? "bg-primary text-primary-foreground border-primary" : "bg-background"
                )}
              >
                На выходных
              </button>
            </div>

            {/* Calendar */}
            {renderCalendar()}
          </div>

          {/* Sticky Footer Action Bar */}
          <div className="border-t border-gray-200/80 bg-white p-4 pb-[calc(16px+env(safe-area-inset-bottom))] flex items-center justify-between shrink-0">
            <button 
              onClick={handleMobileReset}
              className="px-4 py-2 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
            >
              Сбросить
            </button>
            <Button 
              onClick={handleMobileApply}
              variant="default"
              className="rounded-full shadow-lg active:scale-95 transition-all px-8 font-semibold"
            >
              Готово
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        {trigger || triggerButton}
      </PopoverTrigger>
      <PopoverPanelContent 
        className="w-[720px] min-h-[350px] h-auto max-h-[80vh] overflow-auto bg-card p-6" 
        align="start"
      >
        {desktopContent}
      </PopoverPanelContent>
    </Popover>
  );
}
