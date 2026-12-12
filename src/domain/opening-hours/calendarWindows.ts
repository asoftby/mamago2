/** Calendar-day opening windows. End earlier than start means the next day. */
export type HoursInterval = { startTime: string; endTime: string };
export type HoursWindow = { startMin: number; endMin: number };
type Day = "SUN" | "MON" | "TUE" | "WED" | "THU" | "FRI" | "SAT";
type CalendarSchedule = {
  rules: Array<{ dayOfWeek: Day; isOpen: boolean; allDay: boolean; intervals: HoursInterval[] }>;
  exceptions: Array<{ date: string; isClosed: boolean; allDay: boolean; intervals: HoursInterval[] }>;
};
const DAYS: Day[] = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

export function shiftCalendarDate(date: string, days: number): string {
  const value = new Date(date + "T00:00:00Z");
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function weekdayOf(date: string): Day {
  return DAYS[new Date(date + "T00:00:00Z").getUTCDay()]!;
}

export function clockMinutes(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const h = Number(match[1]), m = Number(match[2]);
  return h < 24 && m < 60 ? h * 60 + m : null;
}

export function intervalWindow(interval: HoursInterval): HoursWindow | null {
  const startMin = clockMinutes(interval.startTime);
  const end = interval.endTime === "24:00" ? 1440 : clockMinutes(interval.endTime);
  if (startMin === null || end === null || startMin === end) return null;
  return { startMin, endMin: end < startMin ? end + 1440 : end };
}

export function clockLabel(minutes: number): string {
  const local = minutes % 1440;
  return String(Math.floor(local / 60)).padStart(2, "0") + ":" + String(local % 60).padStart(2, "0");
}

function anchoredWindows(schedule: CalendarSchedule, date: string): HoursWindow[] {
  const exception = schedule.exceptions.find(e => e.date === date);
  const rule = schedule.rules.find(r => r.dayOfWeek === weekdayOf(date));
  const entry = exception ?? rule;
  if (!entry || (exception ? exception.isClosed : !rule?.isOpen)) return [];
  if (entry.allDay) return [{ startMin: 0, endMin: 1440 }];
  return entry.intervals.flatMap(interval => {
    const window = intervalWindow(interval);
    return window ? [window] : [];
  });
}

/** Effective windows starting or continuing on date. Explicit date exceptions override carry-in. */
export function calendarWindows(schedule: CalendarSchedule, date: string): HoursWindow[] {
  const own = anchoredWindows(schedule, date);
  const hasException = schedule.exceptions.some(e => e.date === date);
  const nextHasException = schedule.exceptions.some(e => e.date === shiftCalendarDate(date, 1));
  const carry = hasException ? [] : anchoredWindows(schedule, shiftCalendarDate(date, -1))
    .filter(w => w.endMin > 1440)
    .map(w => ({ startMin: 0, endMin: w.endMin - 1440 }));
  const sorted = [...carry, ...own]
    .map(w => ({ ...w, endMin: nextHasException ? Math.min(w.endMin, 1440) : w.endMin }))
    .sort((a, b) => a.startMin - b.startMin);
  const merged: HoursWindow[] = [];
  for (const w of sorted) {
    const last = merged[merged.length - 1];
    if (last && w.startMin < last.endMin) last.endMin = Math.max(last.endMin, w.endMin);
    else merged.push(w);
  }
  return merged;
}
