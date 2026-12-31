"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { DateKey } from "@/lib/date/dateKey";
import type { PlanScopeFilter } from "@/features/my-plan/lib/planVisibilityView";
import { MobileStrip } from "./MobileStrip";
import { usePlanCalendar } from "./usePlanCalendar";
import { usePlanDayCounts } from "./usePlanDayCounts";
import styles from "./plan-calendar.module.css";

export type PlanCalendarProps = {
  value: DateKey;
  onChange: (d: DateKey) => void;
  /** Overrides the built-in markers (family = "family", child = memberId). */
  dayMarkers?: Record<DateKey, Array<"family" | string>>;
  markerScope?: PlanScopeFilter;
  minDate?: DateKey;
  maxDate?: DateKey;
  /** Кнопка и подпись в строке месяца. */
  headerAction?: ReactNode;
  headerNote?: ReactNode;
};

/** The single plan calendar: one swipe strip on every screen, the same on the server and on the client. */
export function PlanCalendar({ value, onChange, dayMarkers, markerScope = "all", minDate, maxDate, headerAction, headerNote }: PlanCalendarProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const focusAfterMove = useRef(false);

  const calendar = usePlanCalendar({
    value,
    onChange,
    minDate,
    maxDate,
    onKeyboardMove: () => {
      focusAfterMove.current = true;
    },
  });

  // Visible range we need markers for: reported by the strip.
  const [range, setRange] = useState<{ from: DateKey; to: DateKey } | null>(null);
  const onVisibleRange = useCallback((from: DateKey, to: DateKey) => {
    setRange((r) => (r && r.from === from && r.to === to ? r : { from, to }));
  }, []);

  const fetched = usePlanDayCounts(range, { enabled: !dayMarkers, scope: markerScope });

  // After a keyboard move, keep focus on the (possibly re-rendered) selected cell.
  useEffect(() => {
    if (!focusAfterMove.current) return;
    focusAfterMove.current = false;
    rootRef.current?.querySelector<HTMLElement>(`[data-day="${value}"]`)?.focus({ preventScroll: true });
  }, [value]);

  return (
    <div ref={rootRef} className={styles.root} data-plan-calendar>
      <MobileStrip
        value={value}
        markers={dayMarkers ?? fetched}
        minDate={minDate}
        maxDate={maxDate}
        calendar={calendar}
        onVisibleRange={onVisibleRange}
        headerAction={headerAction}
        headerNote={headerNote}
      />
    </div>
  );
}
