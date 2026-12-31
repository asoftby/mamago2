"use client";

import { useCallback, useEffect, useState, type KeyboardEvent } from "react";
import { addDays, todayKey, type DateKey } from "@/lib/date/dateKey";

type Options = {
  value: DateKey;
  onChange: (d: DateKey) => void;
  minDate?: DateKey;
  maxDate?: DateKey;
  /** Called when the selection moved by keyboard, so the caller can restore focus. */
  onKeyboardMove?: () => void;
};

/** Selection/navigation state of the calendar. Selection itself is owned by the caller (`value`). */
export function usePlanCalendar({ value, onChange, minDate, maxDate, onKeyboardMove }: Options) {
  const [today, setToday] = useState<DateKey>(() => todayKey());

  useEffect(() => {
    const refresh = () => setToday(todayKey());
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  const clamp = useCallback(
    (key: DateKey): DateKey => {
      if (minDate && key < minDate) return minDate;
      if (maxDate && key > maxDate) return maxDate;
      return key;
    },
    [minDate, maxDate],
  );

  const select = useCallback(
    (key: DateKey) => {
      const next = clamp(key);
      if (next !== value) onChange(next);
    },
    [clamp, onChange, value],
  );

  const onKeyDown = useCallback(
    (e: KeyboardEvent) => {
      let next: DateKey | null = null;
      if (e.key === "ArrowLeft") next = addDays(value, -1);
      else if (e.key === "ArrowRight") next = addDays(value, 1);
      else if (e.key === "PageUp") next = addDays(value, -7);
      else if (e.key === "PageDown") next = addDays(value, 7);
      else if (e.key === "Home") next = today;
      if (!next) return;
      e.preventDefault();
      onKeyboardMove?.();
      select(next);
    },
    [onKeyboardMove, select, today, value],
  );

  return { today, select, onKeyDown };
}
