"use client";

import { useState } from "react";
import { SessionTicketLinkFields } from "./SessionTicketLinkFields";
import { ChevronDown, ChevronUp, Trash2, Plus } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader,
  AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Calendar } from "@/components/ui/calendar";
import { DatePicker } from "@/components/ui/date-picker";
import { cn } from "@/lib/utils";
import { SESSION_TITLE_MAX_LENGTH } from "@/lib/event/sessionTitle";
import { resolveScheduleItemTimeOrder } from "@/lib/event/scheduleItemTimeOrder";
import { formatLocalPlanDate, getLocalDateKey } from "@/lib/date/localDateKey";
import type { EventScheduleItem, EventScheduleCardProps, RecurrenceUnit, ScheduleGroupUpdates, ScheduleSessionUpdates } from "./types";

const REPEAT_OPTIONS: { unit: RecurrenceUnit | null; label: string }[] = [
  { unit: null, label: "Не повторять" },
  { unit: "day", label: "Каждый день" },
  { unit: "week", label: "Каждую неделю" },
  { unit: "month", label: "Каждый месяц" },
  { unit: "year", label: "Каждый год" },
];

/** YYYY-MM-DD → локальная дата без сдвига часового пояса. */
function toDate(value: string | null): Date | null {
  return value ? new Date(`${value.slice(0, 10)}T00:00:00`) : null;
}

function sayDate(value: string): string {
  return toDate(value)!.toLocaleDateString("ru-RU", { day: "numeric", month: "long" });
}

/** Что получилось — словами, под календарём. */
function describeSchedule(item: EventScheduleItem): string {
  if (!item.date) return item.isMultiDay ? "Нажмите первый день" : "Нажмите на день события";
  if (item.isMultiDay && !item.dateEnd) return `С ${sayDate(item.date)}. Теперь нажмите последний день`;
  const when = item.isMultiDay && item.dateEnd
    ? `С ${sayDate(item.date)} по ${sayDate(item.dateEnd)}`
    : sayDate(item.date);
  if (!item.recurringEnabled) return `${when}.`;
  const repeat = REPEAT_OPTIONS.find((option) => option.unit === item.recurrenceUnit)!.label.toLowerCase();
  const every = item.recurrenceInterval > 1 ? `, интервал ${item.recurrenceInterval}` : "";
  return item.recurrenceUntil
    ? `${when}, ${repeat}${every} до ${sayDate(item.recurrenceUntil)}.`
    : `${when}, ${repeat}${every}. Укажите, до какого дня повторять.`;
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
  const handleUpdate = (updates: ScheduleGroupUpdates) => {
    onChange(updates);
  };

  const selectedDate = toDate(item.date);
  const endDate = item.isMultiDay ? toDate(item.dateEnd ?? null) : null;

  // Одно нажатие — день. Для нескольких дней: первое — начало, второе — конец.
  const handleDateSelect = (picked: Date | null) => {
    if (!picked) return;
    const next = getLocalDateKey(picked);
    const completesRange = item.isMultiDay && item.date && !item.dateEnd && next > item.date;
    handleUpdate(completesRange ? { dateEnd: next } : { date: next, dateEnd: null });
  };

  return (
    <div className="bg-white border border-gray-200 rounded-xl min-w-0 w-full overflow-hidden">
      {/* Шапка нужна, только когда дат несколько */}
      {canRemove && <div className="flex items-center justify-between px-3 py-4 sm:px-6 border-b border-gray-100">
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
      </div>}

      {/* Collapsed Summary */}
      {canRemove && isCollapsed && (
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
      {!(canRemove && isCollapsed) && (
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

          <div className="max-w-sm space-y-2">
            <Calendar
              size="compact"
              disabled={disabled}
              disablePast
              value={item.isMultiDay ? null : selectedDate}
              defaultMonth={selectedDate ?? undefined}
              rangeStart={item.isMultiDay ? selectedDate : null}
              rangeEnd={endDate}
              onChange={handleDateSelect}
            />
            <p role="status" className="text-sm text-text-muted">
              {describeSchedule(item)}
            </p>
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

          <div id={`recurring-${item.id}`} role="group" aria-label="Повтор" className="flex flex-wrap gap-2 border-t border-gray-100 pt-4">
            {REPEAT_OPTIONS.map(({ unit, label }) => {
              const active = unit === null ? !item.recurringEnabled : item.recurringEnabled && item.recurrenceUnit === unit;
              return (
                <Button key={label} type="button" variant={active ? "default" : "outline"} aria-pressed={active}
                  data-chip={active ? "on" : "off"}
                  className="min-h-11 rounded-full shadow-none" disabled={disabled}
                  onClick={() => handleUpdate(unit === null
                    ? { recurringEnabled: false }
                    : { recurringEnabled: true, recurrenceUnit: unit })}>
                  {label}
                </Button>
              );
            })}
          </div>

          {item.recurringEnabled && (
            <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
              <div className="space-y-2">
                <Label htmlFor={`until-${item.id}`} className="text-sm font-medium text-gray-900">
                  Повторять до
                </Label>
                <DatePicker
                  value={toDate(item.recurrenceUntil)}
                  disabled={disabled}
                  disablePast
                  placeholder="Выберите дату"
                  onDateChange={(date) => date && handleUpdate({ recurrenceUntil: getLocalDateKey(date) })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor={`interval-${item.id}`} className="text-sm font-medium text-gray-900">
                  Интервал (1 — без пропусков)
                </Label>
                <Input
                  id={`interval-${item.id}`}
                  type="number"
                  disabled={disabled}
                  min="1"
                  value={item.recurrenceInterval}
                  onChange={(e) => handleUpdate({ recurrenceInterval: parseInt(e.target.value) || 1 })}
                />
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
        <div>
          <button
            type="button"
            onClick={() => setIsTitleOpen(true)}
            className="-my-2 inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline"
          >
            + Дополнительная информация
          </button>
        </div>
      ) : null}

      <SessionTicketLinkFields item={item} onChange={handleUpdate} disabled={disabled} />
    </>
  );
}
