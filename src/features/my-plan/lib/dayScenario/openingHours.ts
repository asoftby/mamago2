/**
 * Pure evaluation of a Place's opening hours for one calendar day, for the
 * day-scenario filler places. No database, no clock.
 *
 * - WEEKLY: the day's rule and previous-day overnight carry decide (date exceptions override carry and rule).
 * - ALWAYS_OPEN: open all day.
 * - BY_APPOINTMENT / TEMPORARILY_CLOSED: never offered as a filler.
 * - No hours record at all: availability is unknown (offered with a note).
 */

import { calendarWindows, weekdayOf } from "@/domain/opening-hours/calendarWindows";
export { weekdayOf };

export type HoursDay = "MON" | "TUE" | "WED" | "THU" | "FRI" | "SAT" | "SUN";
export type HoursMode = "WEEKLY" | "ALWAYS_OPEN" | "BY_APPOINTMENT" | "TEMPORARILY_CLOSED";

export type HoursInterval = { startTime: string; endTime: string };
export type HoursRule = { dayOfWeek: HoursDay; isOpen: boolean; allDay: boolean; intervals: HoursInterval[] };
export type HoursException = { date: string; isClosed: boolean; allDay: boolean; intervals: HoursInterval[] };
export type PlaceHours = {
  mode: HoursMode;
  timezone: string;
  rules: HoursRule[];
  exceptions: HoursException[];
};

/** Open ranges as minutes since local midnight, end exclusive (0..1440). */
export type DayAvailability =
  | { kind: "unknown" }
  | { kind: "always" }
  | { kind: "closed" }
  | { kind: "windows"; windows: { startMin: number; endMin: number }[] };

/** `hours` null = the place has no hours record. */
export function resolveDayAvailability(hours: PlaceHours | null, dateIso: string): DayAvailability {
  if (!hours) return { kind: "unknown" };
  if (hours.mode === "BY_APPOINTMENT" || hours.mode === "TEMPORARILY_CLOSED") return { kind: "closed" };
  if (hours.mode === "ALWAYS_OPEN") return { kind: "always" };

  const windows = calendarWindows(hours, dateIso)
    .map(w => ({ ...w, endMin: Math.min(w.endMin, 1440) }));
  if (windows.length === 1 && windows[0].startMin === 0 && windows[0].endMin === 1440) {
    return { kind: "always" };
  }
  return windows.length > 0 ? { kind: "windows", windows } : { kind: "closed" };
}
