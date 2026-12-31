"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Loader2 } from "@/components/icons/solar";
import { Toggle } from "@/components/ui/Toggle";
import { ChevronDownIcon } from "@/components/icons/solar";
import {
  getPlanReminderOffsetOptions,
  resolveBrowserTimeZone,
} from "@/lib/notifications/planNotificationScheduleUi";
import { cn } from "@/lib/utils";
import { toast } from "@/lib/toast";

type ScheduleData = {
  timeZone: string;
  timeZoneMode: "AUTO" | "MANUAL";
  planEveningEnabled: boolean;
  planEveningTime: string;
  planEveningNextRunAt: string;
  planReminderEnabled: boolean;
  planReminderOffsetMinutes: number;
  canUseFiveMinuteReminder: boolean;
};

function detectBrowserTimeZone(): string | null {
  try {
    return resolveBrowserTimeZone(
      Intl.DateTimeFormat().resolvedOptions().timeZone,
    );
  } catch {
    return null;
  }
}

function formatOffsetLabel(minutes: number): string {
  if (minutes === 5) return "5 минут · тест";
  if (minutes === 30) return "30 минут";
  if (minutes === 60) return "1 час";
  if (minutes === 120) return "2 часа";
  if (minutes === 180) return "3 часа";
  return `${minutes} минут`;
}

const FIELD =
  "h-11 rounded-full border-0 bg-[#F6F1E9] px-4 text-[14px] text-[#141210] outline-none focus-visible:ring-2 focus-visible:ring-[#EF8759]";

/** Одна настройка расписания; значение видно, только пока она включена. */
function ScheduleRow(props: {
  title: string;
  hint: string;
  checked: boolean;
  disabled: boolean;
  onChange: (value: boolean) => void;
  children: ReactNode;
}) {
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[14px] font-semibold text-[#141210]">{props.title}</p>
          <p className="text-[13px] leading-5 text-[#8a8179]">{props.hint}</p>
        </div>
        <Toggle checked={props.checked} onChange={props.onChange} disabled={props.disabled} aria-label={props.title} />
      </div>
      {props.checked ? <div className="mt-2">{props.children}</div> : null}
    </div>
  );
}

export function PlanNotificationScheduleSettings() {
  const [schedule, setSchedule] = useState<ScheduleData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const autoSyncedRef = useRef(false);

  const browserTimeZone = useMemo(() => detectBrowserTimeZone(), []);
  const load = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const response = await fetch("/api/notifications/schedule", {
        credentials: "include",
      });
      if (!response.ok) throw new Error("Не удалось загрузить расписание");
      setSchedule((await response.json()) as ScheduleData);
    } catch (error) {
      setLoadFailed(true);
      toast.error(
        error instanceof Error ? error.message : "Не удалось загрузить расписание",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const save = useCallback(
    async (patch: Partial<ScheduleData>) => {
      if (!schedule) return;
      const previous = schedule;
      setSchedule({ ...schedule, ...patch });
      setSaving(true);
      try {
        const response = await fetch("/api/notifications/schedule", {
          method: "PATCH",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        });
        const json = (await response.json().catch(() => null)) as
          | (ScheduleData & { message?: string })
          | null;
        if (!response.ok || !json) {
          throw new Error(json?.message ?? "Не удалось сохранить расписание");
        }
        setSchedule(json);
      } catch (error) {
        setSchedule(previous);
        toast.error(
          error instanceof Error ? error.message : "Не удалось сохранить расписание",
        );
      } finally {
        setSaving(false);
      }
    },
    [schedule],
  );

  useEffect(() => {
    if (
      autoSyncedRef.current ||
      !schedule ||
      schedule.timeZoneMode !== "AUTO" ||
      !browserTimeZone ||
      browserTimeZone === schedule.timeZone
    ) {
      return;
    }
    autoSyncedRef.current = true;
    void save({ timeZone: browserTimeZone, timeZoneMode: "AUTO" });
  }, [browserTimeZone, save, schedule]);

  if (loading) {
    return (
      <div className="mt-4 flex items-center gap-2 text-[13px] text-[#8a8179]">
        <Loader2 className="h-4 w-4 animate-spin" />
        Загружаем расписание…
      </div>
    );
  }

  if (!schedule) {
    return (
      <div className="mt-4 flex items-center justify-between gap-3">
        <p className="text-[14px] text-[#A84A22]">
          {loadFailed ? "Не удалось загрузить настройки" : "Настройки недоступны"}
        </p>
        <button type="button" onClick={() => void load()} className={cn(FIELD, "font-medium")}>
          Повторить
        </button>
      </div>
    );
  }

  const reminderOffsets = getPlanReminderOffsetOptions(
    schedule.canUseFiveMinuteReminder,
  );

  return (
    <div className="mt-4 space-y-4">
      <ScheduleRow
        title="Вечером накануне"
        hint="Одна сводка обо всём плане на завтра"
        checked={schedule.planEveningEnabled}
        disabled={saving}
        onChange={(value) => void save({ planEveningEnabled: value })}
      >
        <input
          type="time"
          value={schedule.planEveningTime}
          disabled={saving}
          onChange={(event) => void save({ planEveningTime: event.target.value })}
          className={FIELD}
          aria-label="Время вечернего уведомления"
        />
      </ScheduleRow>
      <ScheduleRow
        title="Перед событием"
        hint="Напомнить незадолго до начала"
        checked={schedule.planReminderEnabled}
        disabled={saving}
        onChange={(value) => void save({ planReminderEnabled: value })}
      >
        {/* своя стрелка: системную нельзя отодвинуть от края */}
        <span className="relative inline-block">
          <select
            value={schedule.planReminderOffsetMinutes}
            disabled={saving}
            onChange={(event) => void save({ planReminderOffsetMinutes: Number(event.target.value) })}
            className={cn(FIELD, "appearance-none pr-11")}
            aria-label="За сколько напоминать о событии"
          >
            {reminderOffsets.map((minutes) => (
              <option key={minutes} value={minutes}>
                {formatOffsetLabel(minutes)}
              </option>
            ))}
          </select>
          <ChevronDownIcon aria-hidden className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#141210]" />
        </span>
      </ScheduleRow>
    </div>
  );
}
