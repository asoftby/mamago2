"use client";

import React from "react";
import { ChoiceSelect } from "@/components/ui/card-select";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { DayScheduleEditor } from "./DayScheduleEditor";
import {
  ALL_DAYS,
  WEEKEND_DAYS,
  MODE_LABELS,
} from "./openingHours.types";
import type { OpeningHoursData, DayRule } from "./openingHours.types";
import type { OpeningHoursMode } from "@prisma/client";

interface OpeningHoursEditorProps {
  value: OpeningHoursData | null;
  onChange: (value: OpeningHoursData) => void;
  timezone?: string;
  disabled?: boolean;
}

/**
 * Create default opening hours data
 */
function createDefaultData(timezone: string): OpeningHoursData {
  return {
    mode: "WEEKLY",
    timezone,
    rules: ALL_DAYS.map((day) => ({
      dayOfWeek: day,
      isOpen: !WEEKEND_DAYS.includes(day),
      allDay: false,
      intervals: !WEEKEND_DAYS.includes(day)
        ? [{ startTime: "09:00", endTime: "18:00" }]
        : [],
    })),
  };
}

/**
 * OpeningHoursEditor component
 * Controlled component for editing opening hours
 */
export function OpeningHoursEditor({
  value,
  onChange,
  timezone = "Europe/Minsk",
  disabled = false,
}: OpeningHoursEditorProps) {
  const data = value || createDefaultData(timezone);

  const handleModeChange = (mode: OpeningHoursMode) => {
    onChange({ ...data, mode });
  };

  const handleNoteChange = (note: string) => {
    onChange({ ...data, note: note || undefined });
  };

  const handleDayChange = (updatedDay: DayRule) => {
    const newRules = data.rules.map((rule) =>
      rule.dayOfWeek === updatedDay.dayOfWeek ? updatedDay : rule
    );
    onChange({ ...data, rules: newRules });
  };

  /** Открывает выбранные дни с часами понедельника (или 09:00–18:00), остальные делает выходными. */
  const applyPreset = (isWorkday: (day: DayRule["dayOfWeek"]) => boolean) => {
    const monday = data.rules.find((rule) => rule.dayOfWeek === "MON");
    const source = monday?.isOpen
      ? monday
      : { allDay: false, intervals: [{ startTime: "09:00", endTime: "18:00" }] };
    onChange({
      ...data,
      rules: data.rules.map((rule) =>
        isWorkday(rule.dayOfWeek)
          ? { ...rule, isOpen: true, allDay: source.allDay, intervals: source.intervals.map((item) => ({ ...item })) }
          : { ...rule, isOpen: false, allDay: false, intervals: [] },
      ),
    });
  };

  return (
    <div className="space-y-6">
      {/* Mode selector */}
      <div className="space-y-2">
        <Label>Режим работы</Label>
        {disabled ? (
          <p className="text-base">{MODE_LABELS[data.mode]}</p>
        ) : (
          <ChoiceSelect
            title="Режим работы"
            value={data.mode}
            onChange={(mode) => handleModeChange(mode as OpeningHoursMode)}
            options={Object.entries(MODE_LABELS).map(([value, label]) => ({ value, label }))}
          />
        )}
      </div>

      {/* Note field for TEMPORARILY_CLOSED */}
      {data.mode === "TEMPORARILY_CLOSED" && (
        <div className="space-y-2">
          <Label>Примечание</Label>
          <Textarea
            value={data.note || ""}
            onChange={(e) => handleNoteChange(e.target.value)}
            placeholder="Например: Закрыто на ремонт до 15 марта"
            rows={2}
            disabled={disabled}
          />
        </div>
      )}

      {/* Weekly schedule */}
      {data.mode === "WEEKLY" && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => applyPreset((day) => !WEEKEND_DAYS.includes(day))}>
              Будни
            </Button>
            <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => applyPreset(() => true)}>
              Ежедневно
            </Button>
          </div>

          <div className="divide-y divide-border rounded-2xl border border-border px-3">
            {data.rules.map((day) => (
              <DayScheduleEditor
                key={day.dayOfWeek}
                day={day}
                onChange={handleDayChange}
                disabled={disabled}
              />
            ))}
          </div>
        </div>
      )}

      {/* Info messages for special modes */}
      {data.mode === "ALWAYS_OPEN" && (
        <div className="text-sm text-muted-foreground p-4 bg-muted rounded-lg">
          Место работает круглосуточно, без выходных
        </div>
      )}

      {data.mode === "BY_APPOINTMENT" && (
        <div className="text-sm text-muted-foreground p-4 bg-muted rounded-lg">
          Посещение только по предварительной записи
        </div>
      )}
    </div>
  );
}
