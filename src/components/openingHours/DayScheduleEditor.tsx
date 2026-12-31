"use client";

import React from "react";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { X } from "@/components/icons/solar";
import { DAY_LABELS, DAY_SHORT_LABELS } from "./openingHours.types";
import type { DayRule } from "./openingHours.types";

interface DayScheduleEditorProps {
  day: DayRule;
  onChange: (day: DayRule) => void;
  disabled?: boolean;
}

/**
 * DayScheduleEditor component
 * Edits schedule for a single day
 */
export function DayScheduleEditor({ day, onChange, disabled = false }: DayScheduleEditorProps) {
  const handleOpenToggle = (checked: boolean) => {
    onChange({
      ...day,
      isOpen: checked,
      allDay: false,
      intervals: checked ? [{ startTime: "09:00", endTime: "18:00" }] : [],
    });
  };

  const handleAllDayToggle = (checked: boolean) => {
    onChange({
      ...day,
      allDay: checked,
      intervals: checked ? [] : [{ startTime: "09:00", endTime: "18:00" }],
    });
  };

  const handleIntervalChange = (index: number, field: "startTime" | "endTime", value: string) => {
    const newIntervals = [...day.intervals];
    newIntervals[index] = { ...newIntervals[index], [field]: value };
    onChange({ ...day, intervals: newIntervals });
  };

  /** Перерыв делит рабочий день на два интервала. */
  const handleAddInterval = () => {
    if (day.intervals.length !== 1) return;
    const [first] = day.intervals;
    onChange({
      ...day,
      intervals: [
        { startTime: first.startTime, endTime: "13:00" },
        { startTime: "14:00", endTime: first.endTime },
      ],
    });
  };

  const handleRemoveInterval = (index: number) => {
    onChange({
      ...day,
      intervals: day.intervals.filter((_, i) => i !== index),
    });
  };

  const dayName = DAY_LABELS[day.dayOfWeek];
  const chip = "h-9 cursor-pointer touch-manipulation rounded-full bg-[#F6F1E9] px-3 text-sm font-semibold text-[#141210] outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-50";

  return (
    <div className="flex items-start gap-3 py-2">
      <span className="flex h-11 w-7 shrink-0 items-center text-base font-semibold" title={dayName}>
        {DAY_SHORT_LABELS[day.dayOfWeek]}
      </span>
      <span className="flex h-11 shrink-0 items-center">
        <Switch checked={day.isOpen} onCheckedChange={handleOpenToggle} disabled={disabled} aria-label={`${dayName}: открыто`} />
      </span>

      <div className="min-w-0 flex-1">
        {!day.isOpen ? (
          <p className="flex h-11 items-center text-base text-muted-foreground">Выходной</p>
        ) : day.allDay ? (
          <p className="flex h-11 items-center text-base">Круглосуточно</p>
        ) : (
          <div className="space-y-2">
            {day.intervals.map((interval, index) => (
              <div key={index} className="flex items-center gap-1.5">
                <Input type="time" className="min-w-0 flex-1 px-2 text-center" aria-label={`${dayName}: открытие ${index + 1}`} value={interval.startTime} onChange={(e) => handleIntervalChange(index, "startTime", e.target.value)} disabled={disabled} />
                <span className="text-muted-foreground">–</span>
                <Input type="time" className="min-w-0 flex-1 px-2 text-center" aria-label={`${dayName}: закрытие ${index + 1}`} value={interval.endTime} onChange={(e) => handleIntervalChange(index, "endTime", e.target.value)} disabled={disabled} />
                {day.intervals.length > 1 ? (
                  <Button type="button" variant="ghost" size="icon" aria-label={`${dayName}: убрать интервал ${index + 1}`} onClick={() => handleRemoveInterval(index)} disabled={disabled}>
                    <X className="h-4 w-4" />
                  </Button>
                ) : null}
              </div>
            ))}
          </div>
        )}

        {day.isOpen ? (
          <div className="flex flex-wrap gap-2 pt-2">
            <button type="button" className={chip} disabled={disabled} onClick={() => handleAllDayToggle(!day.allDay)}>
              {day.allDay ? "Указать часы" : "Круглосуточно"}
            </button>
            {!day.allDay && day.intervals.length < 2 ? (
              <button type="button" className={chip} disabled={disabled} onClick={handleAddInterval}>
                Добавить перерыв
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
