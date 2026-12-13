import { addDaysLocal } from "@/lib/date/localDateKey";
import { expandScheduleItemDates, isLocalDateString } from "./expandScheduleItemDates";
import { getEventBookingSchedule } from "./eventBookingSchedule";
import { normalizeSessionTitle } from "./sessionTitle";
import { explicitSessionTicketUrl } from "./sessionTicketUrl";

export type ScheduleJsonLike = {
  dates?: unknown;
  startTime?: unknown;
  scheduleItems?: unknown;
  repeatEnabled?: unknown;
  repeatUnit?: unknown;
  repeatUntil?: unknown;
};

export type ScheduleOccurrence = {
  date: string;
  startTime: string;
  /** Название сеанса (формат кинопоказов). Ключ отсутствует, если названия нет. */
  title?: string;
  /** Undefined preserves legacy metadata; null explicitly inherits the event URL. */
  buyUrl?: string | null;
};

type RecurrenceUnit = "day" | "week" | "month" | "year";

type ScheduleItemLike = {
  date?: unknown;
  dateEnd?: unknown;
  startTime?: unknown;
  title?: unknown;
  buyUrl?: unknown;
  buyUrlOverrides?: unknown;
  recurringEnabled?: unknown;
  recurrenceInterval?: unknown;
  recurrenceUnit?: unknown;
  recurrenceUntil?: unknown;
};

const TIME_RE = /^\d{2}:\d{2}$/;
const MAX_RECURRENCE_PERIODS = 10_000;

function normalizeStartTime(value: unknown, fallback = "10:00"): string {
  return typeof value === "string" && TIME_RE.test(value) ? value : fallback;
}

function normalizeRecurrenceUnit(value: unknown): RecurrenceUnit | null {
  return value === "day" || value === "week" || value === "month" || value === "year"
    ? value
    : null;
}

function normalizeRecurrenceInterval(value: unknown): number {
  const parsed =
    typeof value === "number"
      ? value
      : typeof value === "string" && /^\d+$/.test(value.trim())
        ? Number(value)
        : NaN;
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 1;
}

function parseLocalDateParts(value: string): { year: number; month: number; day: number } {
  const [year, month, day] = value.split("-").map(Number);
  return { year, month, day };
}

function formatLocalDateParts(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Calendar-only recurrence shift. UTC is used only as a neutral calendar
 * arithmetic container; no venue/local timezone conversion happens here.
 */
function shiftLocalDate(value: string, amount: number, unit: RecurrenceUnit): string {
  if (unit === "day") return addDaysLocal(value, amount);
  if (unit === "week") return addDaysLocal(value, amount * 7);

  const { year, month, day } = parseLocalDateParts(value);

  if (unit === "year") {
    const nextYear = year + amount;
    const nextDay = Math.min(day, daysInMonth(nextYear, month));
    return formatLocalDateParts(nextYear, month, nextDay);
  }

  const absoluteMonth = year * 12 + (month - 1) + amount;
  const nextYear = Math.floor(absoluteMonth / 12);
  const nextMonthIndex = absoluteMonth - nextYear * 12;
  const nextMonth = nextMonthIndex + 1;
  const nextDay = Math.min(day, daysInMonth(nextYear, nextMonth));
  return formatLocalDateParts(nextYear, nextMonth, nextDay);
}

function dayDistance(start: string, end: string): number {
  const s = parseLocalDateParts(start);
  const e = parseLocalDateParts(end);
  const startMs = Date.UTC(s.year, s.month - 1, s.day);
  const endMs = Date.UTC(e.year, e.month - 1, e.day);
  return Math.max(0, Math.round((endMs - startMs) / 86_400_000));
}

/** Inclusive local-date window (YYYY-MM-DD). Lets read paths avoid materializing unrelated days. */
export type ScheduleOccurrenceWindow = { from: string; to: string };

/**
 * First recurrence period that can still reach `from`, found arithmetically instead of by walking
 * every earlier period. Deliberately conservative (steps back two periods and the item's span):
 * the loop below applies the exact filter, so being early only costs a couple of iterations,
 * while being late would lose occurrences.
 */
function firstPeriodIndex(
  baseStart: string,
  spanDays: number,
  interval: number,
  unit: RecurrenceUnit,
  from: string,
): number {
  if (from <= baseStart) return 0;
  let elapsed: number;
  let span: number;
  if (unit === "day" || unit === "week") {
    const days = dayDistance(baseStart, from);
    elapsed = unit === "day" ? days : days / 7;
    span = unit === "day" ? spanDays : spanDays / 7;
  } else {
    const s = parseLocalDateParts(baseStart);
    const f = parseLocalDateParts(from);
    const months = f.year * 12 + f.month - (s.year * 12 + s.month);
    elapsed = unit === "month" ? months : months / 12;
    span = unit === "month" ? spanDays / 28 : spanDays / 365;
  }
  return Math.max(0, Math.floor((elapsed - span) / interval) - 2);
}

function expandScheduleItemOccurrences(
  item: ScheduleItemLike,
  fallbackStartTime: string,
  window?: ScheduleOccurrenceWindow,
): ScheduleOccurrence[] {
  const baseDates = expandScheduleItemDates([item]);
  if (baseDates.length === 0) return [];

  const startTime = normalizeStartTime(item.startTime, fallbackStartTime);
  const title = normalizeSessionTitle(item.title);
  const overrides = new Map<string, string | null | undefined>();
  if (Array.isArray(item.buyUrlOverrides)) {
    for (const raw of item.buyUrlOverrides) {
      if (raw && typeof raw === "object" && isLocalDateString(raw.date)) {
        overrides.set(raw.date, explicitSessionTicketUrl(raw.buyUrl));
      }
    }
  }
  const baseBuyUrl = item.buyUrl === undefined && Array.isArray(item.buyUrlOverrides)
    ? null : explicitSessionTicketUrl(item.buyUrl);
  const withTitle = (date: string): ScheduleOccurrence => {
    const buyUrl = overrides.has(date) ? overrides.get(date) : baseBuyUrl;
    return { date, startTime, ...(title ? { title } : {}), ...(buyUrl !== undefined ? { buyUrl } : {}) };
  };
  const baseStart = baseDates[0]!;
  const baseEnd = baseDates[baseDates.length - 1]!;

  const recurrenceUnit = normalizeRecurrenceUnit(item.recurrenceUnit);
  const recurrenceUntil = isLocalDateString(item.recurrenceUntil)
    ? item.recurrenceUntil
    : null;
  const recurring = item.recurringEnabled === true && recurrenceUnit !== null && recurrenceUntil !== null;

  if (!recurring) {
    return baseDates.map(withTitle);
  }

  const interval = normalizeRecurrenceInterval(item.recurrenceInterval);
  const spanDays = dayDistance(baseStart, baseEnd);
  const occurrences: ScheduleOccurrence[] = [];

  const firstPeriod = window ? firstPeriodIndex(baseStart, spanDays, interval, recurrenceUnit, window.from) : 0;
  for (let periodIndex = firstPeriod; periodIndex < MAX_RECURRENCE_PERIODS; periodIndex += 1) {
    const periodStart = shiftLocalDate(baseStart, periodIndex * interval, recurrenceUnit);
    if (periodStart > recurrenceUntil) break;
    if (window && periodStart > window.to) break;

    const periodEnd = addDaysLocal(periodStart, spanDays);
    if (window && periodEnd < window.from) continue;
    const effectiveEnd = periodEnd <= recurrenceUntil ? periodEnd : recurrenceUntil;
    const periodDates = expandScheduleItemDates([{ date: periodStart, dateEnd: effectiveEnd }]);
    occurrences.push(...periodDates.map(withTitle));
  }

  return occurrences;
}

/**
 * Canonical schedule materialization for ActivitySession rows.
 *
 * Each schedule item keeps its own start time. Date ranges are expanded
 * inclusively. Recurrence repeats the entire range by its configured
 * interval/unit up to recurrenceUntil (inclusive). Duplicate date+time
 * occurrences are collapsed, while two different times on the same date are
 * preserved as two distinct sessions.
 *
 * With `window`, only occurrences inside the inclusive date window are returned,
 * and periods outside it are skipped (not expanded) - the result equals the
 * unwindowed list filtered by date, at a cost independent of how long the
 * schedule has been running.
 */
export function extractScheduleOccurrences(scheduleJson: unknown, window?: ScheduleOccurrenceWindow): ScheduleOccurrence[] {
  const j = scheduleJson as ScheduleJsonLike | null | undefined;
  const fallbackStartTime = normalizeStartTime(j?.startTime);
  const legacyRecurrenceDefaults: ScheduleItemLike = {
    recurringEnabled: j?.repeatEnabled === true,
    recurrenceInterval: 1,
    recurrenceUnit: j?.repeatUnit,
    recurrenceUntil: j?.repeatUntil,
  };

  let occurrences: ScheduleOccurrence[] = [];
  // Whether `scheduleItems` alone defines the schedule. The legacy `dates` list is only a fallback
  // when the items expand to nothing, and that decision must not depend on the window: an item
  // outside the window still defines the schedule.
  let itemsDefineSchedule = false;

  if (j && Array.isArray(j.scheduleItems) && j.scheduleItems.length > 0) {
    occurrences = (j.scheduleItems as ScheduleItemLike[]).flatMap((item) =>
      expandScheduleItemOccurrences(
        {
          ...legacyRecurrenceDefaults,
          ...item,
          recurringEnabled:
            typeof item.recurringEnabled === "boolean"
              ? item.recurringEnabled
              : legacyRecurrenceDefaults.recurringEnabled,
          recurrenceInterval:
            item.recurrenceInterval ?? legacyRecurrenceDefaults.recurrenceInterval,
          recurrenceUnit: item.recurrenceUnit ?? legacyRecurrenceDefaults.recurrenceUnit,
          recurrenceUntil: item.recurrenceUntil ?? legacyRecurrenceDefaults.recurrenceUntil,
        },
        fallbackStartTime,
        window,
      ),
    );
  }

  if (j && Array.isArray(j.scheduleItems) && j.scheduleItems.length > 0) {
    itemsDefineSchedule = window
      ? (j.scheduleItems as ScheduleItemLike[]).some((item) => expandScheduleItemDates([item]).length > 0)
      : occurrences.length > 0;
  }

  if (!itemsDefineSchedule && j && Array.isArray(j.dates)) {
    const dates = (j.dates as unknown[]).filter(isLocalDateString);
    occurrences = dates.flatMap((date) =>
      expandScheduleItemOccurrences(
        {
          date,
          startTime: fallbackStartTime,
          ...legacyRecurrenceDefaults,
        },
        fallbackStartTime,
        window,
      ),
    );
  }

  const unique = new Map<string, ScheduleOccurrence>();
  const ambiguousTicketInstants = new Set<string>();
  for (const occurrence of occurrences) {
    if (window && (occurrence.date < window.from || occurrence.date > window.to)) continue;
    const key = `${occurrence.date}|${occurrence.startTime}`;
    const previous = unique.get(key);
    if (previous && previous.buyUrl !== occurrence.buyUrl) ambiguousTicketInstants.add(key);
    if (ambiguousTicketInstants.has(key)) {
      // Preserve the existing stored link on ambiguous draft saves. Validation
      // requires separate start times before the author can publish.
      const { buyUrl: _ambiguous, ...withoutTicket } = occurrence;
      void _ambiguous;
      unique.set(key, withoutTicket);
    } else {
      unique.set(key, occurrence);
    }
  }

  for (const [key, slot] of getEventBookingSchedule(scheduleJson)) {
    if (!slot.startTime) continue;
    if (window && (slot.date < window.from || slot.date > window.to)) continue;
    if (!unique.has(key)) unique.set(key, { date: slot.date, startTime: slot.startTime });
  }

  return [...unique.values()].sort((a, b) =>
    a.date === b.date ? a.startTime.localeCompare(b.startTime) : a.date.localeCompare(b.date),
  );
}

/**
 * Backward-compatible date/start-time projection for legacy callers.
 * New write/fingerprint paths must use extractScheduleOccurrences so
 * per-item times and recurrence are not lost.
 */
export function extractScheduleDatesAndStartTime(scheduleJson: unknown): {
  dates: string[];
  startTime: string;
} {
  const j = scheduleJson as ScheduleJsonLike | null | undefined;
  const occurrences = extractScheduleOccurrences(scheduleJson);
  const dates = [...new Set(occurrences.map((occurrence) => occurrence.date))].sort();
  const startTime = occurrences[0]?.startTime ?? normalizeStartTime(j?.startTime);
  return { dates, startTime };
}

export interface MaterializedEventSchedule {
  /** Number of scheduleItems entries carrying a valid dateEnd. Diagnostic only. */
  rawRangeCount: number;
  /** Raw dates.length on the schedule as received. Diagnostic only. */
  boundaryDateCount: number;
  /** Exact occurrence list the ActivitySession writer would create. */
  materializedOccurrences: readonly ScheduleOccurrence[];
  /** One date entry per materialized session; duplicate dates are valid when times differ. */
  materializedDates: readonly string[];
  /** Exact ActivitySession count after date+time deduplication. */
  materializedSessionCount: number;
  firstSessionDate: string | null;
  lastSessionDate: string | null;
}

const EMPTY_MATERIALIZED_SCHEDULE: MaterializedEventSchedule = {
  rawRangeCount: 0,
  boundaryDateCount: 0,
  materializedOccurrences: [],
  materializedDates: [],
  materializedSessionCount: 0,
  firstSessionDate: null,
  lastSessionDate: null,
};

/** Reporting-facing wrapper around the exact occurrence materializer. */
export function materializeEventScheduleSessions(scheduleJson: unknown): MaterializedEventSchedule {
  if (scheduleJson === null || scheduleJson === undefined) {
    return EMPTY_MATERIALIZED_SCHEDULE;
  }

  const j = scheduleJson as ScheduleJsonLike;
  const occurrences = extractScheduleOccurrences(scheduleJson);
  const dates = occurrences.map((occurrence) => occurrence.date);
  const scheduleItems = Array.isArray(j.scheduleItems)
    ? (j.scheduleItems as Array<{ dateEnd?: unknown }>)
    : [];

  return {
    rawRangeCount: scheduleItems.filter((item) => isLocalDateString(item.dateEnd)).length,
    boundaryDateCount: Array.isArray(j.dates) ? j.dates.length : 0,
    materializedOccurrences: occurrences,
    materializedDates: dates,
    materializedSessionCount: occurrences.length,
    firstSessionDate: dates[0] ?? null,
    lastSessionDate: dates[dates.length - 1] ?? null,
  };
}
