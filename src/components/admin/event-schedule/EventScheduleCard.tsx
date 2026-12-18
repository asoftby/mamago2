"use client";

import { useState } from "react";
import { SessionTicketLinkFields } from "./SessionTicketLinkFields";
import { ChevronDown, ChevronUp, Trash2, Plus, Calendar as CalendarIcon } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader,
  AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { cn } from "@/lib/utils";
import { SESSION_TITLE_MAX_LENGTH } from "@/lib/event/sessionTitle";
import { resolveScheduleItemTimeOrder } from "@/lib/event/scheduleItemTimeOrder";
import { formatLocalPlanDate } from "@/lib/date/localDateKey";
import type { EventScheduleItem, EventScheduleCardProps, ScheduleGroupUpdates, ScheduleSessionUpdates } from "./types";

const DEBUG_EDITOR = process.env.NODE_ENV !== "production";

function debugScheduleLog(message: string, payload?: Record<string, unknown>) {
  if (!DEBUG_EDITOR) return;
  if (payload) {
    console.debug(`[EventEditorSchedule] ${message}`, payload);
    return;
  }
  console.debug(`[EventEditorSchedule] ${message}`);
}

function addDurationToTime(startTime: string, durationMinutes?: number): string | null {
  if (!durationMinutes || durationMinutes < 1) return null;
  const match = /^(\d{2}):(\d{2})$/.exec(startTime);
  if (!match) return null;
  const total =
    (Number(match[1]) * 60 + Number(match[2]) + durationMinutes) % (24 * 60);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export function EventScheduleCard({
  items,
  onChange,
  onSessionChange,
  onSessionRemove,
  onAddSession,
  canAddSession,
  onRemove,
  canRemove,
  disabled = false,
  durationMinutes,
}: EventScheduleCardProps) {
  const item = items[0];
  const hasMultipleSessions = items.length > 1;
  const startCounts = new Map<string, number>();
  for (const session of items) {
    if (session.startTime) startCounts.set(session.startTime, (startCounts.get(session.startTime) ?? 0) + 1);
  }
  const [isCollapsed, setIsCollapsed] = useState(item.isCollapsed || false);
  const [isDatePickerOpen, setIsDatePickerOpen] = useState(false);
  const [isUntilPickerOpen, setIsUntilPickerOpen] = useState(false);
  
  // Temporary state for date range selection in multi-day mode
  const [tempStartDate, setTempStartDate] = useState<Date | null>(null);
  const [tempEndDate, setTempEndDate] = useState<Date | null>(null);

  const handleUpdate = (updates: ScheduleGroupUpdates) => {
    onChange(updates);
  };

  // Convert date string to Date object
  const selectedDate = item.date ? new Date(item.date) : null;
  const untilDate = item.recurrenceUntil ? new Date(item.recurrenceUntil) : null;
  
  // Calculate next month for second calendar
  const getNextMonth = () => {
    const baseDate = tempStartDate || selectedDate || new Date();
    const nextMonth = new Date(baseDate);
    nextMonth.setMonth(nextMonth.getMonth() + 1);
    return nextMonth;
  };

  // Handle date selection from calendar
  const handleDateSelect = (date: Date | null) => {
    debugScheduleLog("date select fired", {
      scheduleItemId: item.id,
      isMultiDay: item.isMultiDay,
      selectedDate: date ? date.toISOString() : null,
      currentDate: item.date,
      currentDateEnd: item.dateEnd ?? null,
    });
    if (date) {
      if (!item.isMultiDay) {
        // Single date mode - save immediately
        const dateStr = dateToLocalString(date);
        debugScheduleLog("single date applied", {
          scheduleItemId: item.id,
          nextDate: dateStr,
        });
        handleUpdate({ date: dateStr });
        setIsDatePickerOpen(false);
      } else {
        // Multi-day mode - select range
        if (!tempStartDate || (tempStartDate && tempEndDate)) {
          // Start new selection - clear previous dates
          setTempStartDate(date);
          setTempEndDate(null);
          // Clear the saved date to avoid showing old selection
          handleUpdate({ date: null, dateEnd: null });
        } else {
          // Complete the range
          if (date < tempStartDate) {
            // If selected date is before start, swap them
            setTempEndDate(tempStartDate);
            setTempStartDate(date);
          } else {
            setTempEndDate(date);
          }
        }
      }
    }
  };
  
  // Convert Date to local YYYY-MM-DD string without timezone shift
  const dateToLocalString = (date: Date): string => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };
  
  // Save the selected date range
  const handleSaveDateRange = () => {
    if (tempStartDate) {
      const startStr = dateToLocalString(tempStartDate);
      const updates: ScheduleGroupUpdates = { date: startStr };
      
      // Save end date if selected
      if (tempEndDate) {
        const endStr = dateToLocalString(tempEndDate);
        updates.dateEnd = endStr;
      }
      
      debugScheduleLog("multi-day range applied", {
        scheduleItemId: item.id,
        start: updates.date ?? null,
        end: updates.dateEnd ?? null,
      });
      handleUpdate(updates);
      // Reset temp state
      setTempStartDate(null);
      setTempEndDate(null);
      setIsDatePickerOpen(false);
    }
  };
  
  // Cancel date range selection
  const handleCancelDateRange = () => {
    // Clear the dates in the form
    handleUpdate({ date: null, dateEnd: null });
    // Reset temp state
    setTempStartDate(null);
    setTempEndDate(null);
    setIsDatePickerOpen(false);
  };
  
  // Open date picker and initialize temp state
  const handleOpenDatePicker = (open: boolean) => {
    if (open && item.isMultiDay) {
      // Initialize with current dates if exist
      if (selectedDate) {
        setTempStartDate(selectedDate);
        setTempEndDate(item.dateEnd ? new Date(item.dateEnd) : null);
      }
    } else if (!open) {
      // Reset temp state when closing
      setTempStartDate(null);
      setTempEndDate(null);
    }
    setIsDatePickerOpen(open);
  };

  const handleUntilDateSelect = (date: Date | null) => {
    if (date) {
      const dateStr = dateToLocalString(date);
      handleUpdate({ recurrenceUntil: dateStr });
      setIsUntilPickerOpen(false);
    }
  };

  // Format date for display
  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return "Выберите дату";
    const date = new Date(dateStr);
    return date.toLocaleDateString("ru-RU", { timeZone: "Europe/Minsk",
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  };
  
  // Get short month name (3 letters)
  const getShortMonth = (date: Date): string => {
    const months = ["янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];
    return months[date.getMonth()];
  };
  
  // Format date range for multi-day mode
  const formatDateRange = (startStr: string | null, endStr: string | null) => {
    if (!startStr) return "Выберите дату";
    
    const start = new Date(startStr);
    const startDay = start.getDate();
    const startMonth = getShortMonth(start);
    
    if (!endStr || !item.isMultiDay) {
      // Single date or no end date yet
      return formatDate(startStr);
    }
    
    const end = new Date(endStr);
    const endDay = end.getDate();
    const endMonth = getShortMonth(end);
    
    // Same month: "13-15 мар"
    if (start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear()) {
      return `${startDay}-${endDay} ${startMonth}`;
    }
    
    // Different months: "13 мар - 20 апр"
    return `${startDay} ${startMonth} - ${endDay} ${endMonth}`;
  };

  return (
    <div className="bg-white border border-gray-200 rounded-xl min-w-0 w-full overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-4 sm:px-6 border-b border-gray-100">
        <h3 className="text-base font-medium text-gray-900">Дата</h3>
        <div className="flex items-center gap-2">
          {canRemove && (hasMultipleSessions ? (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button type="button" variant="ghost" size="icon-lg" disabled={disabled}
                  aria-label="Удалить дату и все сеансы" title="Удалить дату и все сеансы">
                  <Trash2 className="size-4 text-text-muted" />
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Удалить дату и все сеансы?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Из расписания будут удалены все сеансы этого блока, включая его повторения.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Отмена</AlertDialogCancel>
                  <AlertDialogAction className="bg-danger text-white hover:bg-danger-hover" onClick={onRemove}>
                    Удалить дату
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          ) : (
            <button type="button" onClick={onRemove} disabled={disabled}
              className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
              title="Удалить дату" aria-label="Удалить дату">
              <Trash2 className="w-4 h-4" />
            </button>
          ))}
          <button
            type="button"
            onClick={() => setIsCollapsed(!isCollapsed)}
            className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-50 rounded-lg transition-colors"
            title={isCollapsed ? "Развернуть" : "Свернуть"}
          >
            {isCollapsed ? (
              <ChevronDown className="w-4 h-4" />
            ) : (
              <ChevronUp className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>

      {/* Collapsed Summary */}
      {isCollapsed && (
        <div className="px-3 py-4 text-sm text-gray-600 space-y-1 break-words sm:px-6">
          <p>
            {item.date || "Дата не выбрана"}
            {item.allDay ? " (весь день)" : hasMultipleSessions ? ` · ${items.map((session) => session.startTime).join(", ")}` : ` ${item.startTime} - ${item.endTime}`}
          </p>
          {items.map((session) => session.title?.trim() ? <p key={session.id} className="text-gray-900">{session.title.trim()}</p> : null)}
          {item.recurringEnabled && (
            <p className="text-xs text-primary">
              Повторяется каждые {item.recurrenceInterval} {item.recurrenceUnit}
            </p>
          )}
        </div>
      )}

      {/* Body */}
      {!isCollapsed && (
        <div className="min-w-0 px-3 py-4 space-y-6 sm:px-6 sm:py-6">
          {/* Multi-day Switch */}
          <div className="flex items-center justify-between">
            <Label htmlFor={`multiday-${item.id}`} className="text-sm font-normal text-gray-700">
              Несколько дней?
            </Label>
            <Switch
              id={`multiday-${item.id}`}
              checked={item.isMultiDay}
              disabled={disabled || hasMultipleSessions}
              onCheckedChange={(checked) => {
                const updates: ScheduleGroupUpdates = { isMultiDay: checked };
                // Clear dateEnd when disabling multi-day mode
                if (!checked) {
                  updates.dateEnd = null;
                }
                handleUpdate(updates);
              }}
            />
          </div>

          {/* Date Picker */}
          <div className="space-y-2">
            <Label htmlFor={`date-${item.id}`} className="text-sm font-medium text-gray-900">
              Дата
            </Label>
            <Popover open={isDatePickerOpen} onOpenChange={handleOpenDatePicker}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  disabled={disabled}
                  className={cn(
                    "w-full h-11 px-4 rounded-lg border border-gray-300 bg-white",
                    "flex items-center justify-between",
                    "text-sm text-left",
                    "hover:border-gray-400 transition-colors",
                    "focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary",
                    !item.date && "text-gray-500"
                  )}
                >
                  <span>{formatDateRange(item.date, item.dateEnd || null)}</span>
                  <CalendarIcon className="w-4 h-4 text-gray-400" />
                </button>
              </PopoverTrigger>
              <PopoverContent 
                className="p-0 bg-white" 
                align="start"
                side="bottom"
                sideOffset={4}
                style={{ width: 'var(--radix-popover-trigger-width)' }}
              >
                <div className="bg-white">
                  <div className={cn(
                    "bg-white",
                    item.isMultiDay ? "flex flex-col sm:flex-row" : ""
                  )}>
                    <div className={cn(
                      "bg-white p-3 sm:p-4",
                      item.isMultiDay
                        ? "flex-1 border-b border-gray-200 sm:border-b-0 sm:border-r"
                        : "w-full"
                    )}>
                      <Calendar
                        size="compact"
                        value={selectedDate}
                        onChange={handleDateSelect}
                        disablePast={true}
                        rangeStart={tempStartDate}
                        rangeEnd={tempEndDate}
                        minDate={tempStartDate && !tempEndDate ? tempStartDate : null}
                      />
                    </div>
                    {item.isMultiDay && (
                      <div className="flex-1 bg-white p-3 sm:p-4">
                        <Calendar
                          size="compact"
                          value={null}
                          onChange={handleDateSelect}
                          disablePast={true}
                          defaultMonth={getNextMonth()}
                          rangeStart={tempStartDate}
                          rangeEnd={tempEndDate}
                          minDate={tempStartDate && !tempEndDate ? tempStartDate : null}
                        />
                      </div>
                    )}
                  </div>
                  
                  {/* Save button for multi-day mode */}
                  {item.isMultiDay && tempStartDate && (
                    <div className="border-t border-gray-200 bg-white p-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div className="text-xs text-gray-600 sm:text-sm">
                        {tempEndDate ? (
                          <span>
                            {tempStartDate.getDate()} {getShortMonth(tempStartDate)}
                            {" — "}
                            {tempEndDate.getDate()} {getShortMonth(tempEndDate)}
                          </span>
                        ) : (
                          <span>Выберите конечную дату</span>
                        )}
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={handleCancelDateRange}
                          className="px-4 py-2 text-sm text-gray-600 hover:text-gray-900 transition-colors"
                        >
                          Очистить
                        </button>
                        <button
                          type="button"
                          onClick={handleSaveDateRange}
                          disabled={!tempStartDate}
                          className={cn(
                            "px-4 py-2 text-sm font-medium rounded-lg transition-colors",
                            "bg-primary text-primary-foreground hover:bg-primary/90",
                            "disabled:opacity-50 disabled:cursor-not-allowed"
                          )}
                        >
                          Сохранить
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </PopoverContent>
            </Popover>
          </div>

          {/* All-day Switch */}
          <div className="flex items-center justify-between">
            <Label htmlFor={`allday-${item.id}`} className="text-sm font-normal text-gray-700">
              Весь день
            </Label>
            <Switch
              id={`allday-${item.id}`}
              checked={item.allDay}
              disabled={disabled || hasMultipleSessions}
              onCheckedChange={(checked) => handleUpdate({ allDay: checked })}
            />
          </div>

          <div className="space-y-4">
            {hasMultipleSessions && (
              <div>
                <h4 className="text-sm font-medium text-text-main">Сеансы</h4>
                <p className="text-xs text-text-muted mt-1">
                  Дата и повторение общие. Чтобы выбрать режим «Весь день» или «Несколько дней», оставьте один сеанс.
                </p>
              </div>
            )}
            {items.map((session, index) => (
              <div key={session.id} className={cn("min-w-0 space-y-3", index > 0 && "border-t border-border pt-4")}>
                {hasMultipleSessions && (
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-text-muted">Сеанс {index + 1}</span>
                    <Button type="button" variant="ghost" size="icon-lg"
                      aria-label={`Удалить сеанс ${session.startTime}`} disabled={disabled}
                      onClick={() => onSessionRemove(session.id)}>
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                )}
                <EventSessionFields item={session} disabled={disabled}
                  durationMinutes={durationMinutes}
                  duplicateStart={(startCounts.get(session.startTime) ?? 0) > 1}
                  onChange={(updates) => onSessionChange(session.id, updates)} />
              </div>
            ))}
            {!item.allDay && !item.isMultiDay && !item.dateEnd && (
              <Button type="button" variant="outline" className="w-full min-h-11 border-dashed"
                disabled={disabled || !canAddSession} onClick={onAddSession}>
                <Plus className="size-4" />
                Добавить сеанс
              </Button>
            )}
          </div>

          {/* Recurring Switch */}
          <div className="flex items-center justify-between pt-2 border-t border-gray-100">
            <Label htmlFor={`recurring-${item.id}`} className="text-sm font-normal text-gray-700">
              Повторять?
            </Label>
            <Switch
              id={`recurring-${item.id}`}
              checked={item.recurringEnabled}
              disabled={disabled}
              onCheckedChange={(checked) => handleUpdate({ recurringEnabled: checked })}
            />
          </div>

          {/* Recurrence Block */}
          {item.recurringEnabled && (
            <div className="space-y-4 pl-4 border-l-2 border-primary/20">
              {/* Repeat Every */}
              <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
                <div className="space-y-2">
                  <Label htmlFor={`interval-${item.id}`} className="text-sm font-medium text-gray-900">
                    Повторять каждые
                  </Label>
                  <Input
                    id={`interval-${item.id}`}
                    type="number"
                    disabled={disabled}
                    min="1"
                    value={item.recurrenceInterval}
                    onChange={(e) =>
                      handleUpdate({ recurrenceInterval: parseInt(e.target.value) || 1 })
                    }
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor={`unit-${item.id}`} className="text-sm font-medium text-gray-900">
                    Период
                  </Label>
                  <Select
                    value={item.recurrenceUnit}
                    disabled={disabled}
                    onValueChange={(value) =>
                      handleUpdate({ recurrenceUnit: value as import("./types").RecurrenceUnit })
                    }
                  >
                    <SelectTrigger id={`unit-${item.id}`} className="w-full min-w-0 max-w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="day">День</SelectItem>
                      <SelectItem value="week">Неделя</SelectItem>
                      <SelectItem value="month">Месяц</SelectItem>
                      <SelectItem value="year">Год</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Until Date */}
              <div className="space-y-2">
                <Label htmlFor={`until-${item.id}`} className="text-sm font-medium text-gray-900">
                  До
                </Label>
                <Popover open={isUntilPickerOpen} onOpenChange={setIsUntilPickerOpen}>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      disabled={disabled}
                      className={cn(
                        "w-full h-11 px-4 rounded-lg border border-gray-300 bg-white",
                        "flex items-center justify-between",
                        "text-sm text-left",
                        "hover:border-gray-400 transition-colors",
                        "focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary",
                        !item.recurrenceUntil && "text-gray-500"
                      )}
                    >
                      <span>{formatDate(item.recurrenceUntil)}</span>
                      <CalendarIcon className="w-4 h-4 text-gray-400" />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent 
                    className="p-0 bg-white" 
                    align="start"
                    side="bottom"
                    sideOffset={4}
                    style={{ width: 'var(--radix-popover-trigger-width)' }}
                  >
                    <div className="bg-white p-3 sm:p-4">
                      <Calendar
                        size="compact"
                        value={untilDate}
                        onChange={handleUntilDateSelect}
                        disablePast={true}
                      />
                    </div>
                  </PopoverContent>
                </Popover>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Per-session fields; changing a time or title does not affect its siblings. */
function EventSessionFields({
  item, onChange: handleUpdate, disabled, durationMinutes, duplicateStart,
}: {
  item: EventScheduleItem;
  onChange: (updates: ScheduleSessionUpdates) => void;
  disabled: boolean;
  durationMinutes?: number;
  duplicateStart: boolean;
}) {
  const [isTitleOpen, setIsTitleOpen] = useState(Boolean(item.title?.trim()));
  const timeOrder = resolveScheduleItemTimeOrder(item);
  return (
    <>
      {/* Time Fields */}
      {!item.allDay && (
        <div className="grid w-full min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
          <div className="min-w-0 space-y-2">
            <Label htmlFor={`start-${item.id}`} className="text-sm font-medium text-gray-900">
              Начало
            </Label>
            <Input
              id={`start-${item.id}`}
              type="time"
              className="block box-border h-11 w-full min-w-0 max-w-full appearance-none rounded-lg border-gray-300 px-3 py-2 text-left text-base [&::-webkit-date-and-time-value]:min-w-0 [&::-webkit-date-and-time-value]:text-left sm:appearance-auto sm:px-4"
              disabled={disabled}
              value={item.startTime}
              aria-invalid={duplicateStart || undefined}
              aria-describedby={duplicateStart ? `duplicate-start-${item.id}` : undefined}
              onChange={(e) => {
                const startTime = e.target.value;
                const calculatedEnd = addDurationToTime(startTime, durationMinutes);
                handleUpdate({
                  startTime,
                  ...(calculatedEnd ? { endTime: calculatedEnd } : {}),
                });
              }}
            />
          </div>
          <div className="min-w-0 space-y-2">
            <Label htmlFor={`end-${item.id}`} className="text-sm font-medium text-gray-900">
              Конец
            </Label>
            <Input
              id={`end-${item.id}`}
              type="time"
              className="block box-border h-11 w-full min-w-0 max-w-full appearance-none rounded-lg border-gray-300 px-3 py-2 text-left text-base [&::-webkit-date-and-time-value]:min-w-0 [&::-webkit-date-and-time-value]:text-left sm:appearance-auto sm:px-4"
              disabled={disabled}
              value={item.endTime}
              onChange={(e) => handleUpdate({ endTime: e.target.value })}
            />
            {timeOrder.crossesMidnight && (
              <p className="text-xs text-gray-500">
                {timeOrder.endDateLabel
                  ? formatLocalPlanDate(timeOrder.endDateLabel)
                  : "Следующий день"}
              </p>
            )}
          </div>
        </div>
      )}

      {duplicateStart && !item.allDay && (
        <p id={`duplicate-start-${item.id}`} className="text-sm text-danger">
          Сеансы с одинаковым началом объединяются. Укажите другое время, чтобы сохранить отдельный сеанс.
        </p>
      )}

      {/* Session title (optional, collapsed by default) */}
      {isTitleOpen || item.title ? (
        <div className="space-y-2">
          <Label htmlFor={`title-${item.id}`} className="text-sm font-medium text-gray-900">
            Дополнительная информация
          </Label>
          <Input
            id={`title-${item.id}`}
            type="text"
            value={item.title ?? ""}
            maxLength={SESSION_TITLE_MAX_LENGTH}
            disabled={disabled}
            onChange={(e) => handleUpdate({ title: e.target.value })}
          />
        </div>
      ) : !disabled ? (
        <button
          type="button"
          onClick={() => setIsTitleOpen(true)}
          className="-my-2 inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline"
        >
          + Дополнительная информация
        </button>
      ) : null}

      <SessionTicketLinkFields item={item} onChange={handleUpdate} disabled={disabled} />
    </>
  );
}
