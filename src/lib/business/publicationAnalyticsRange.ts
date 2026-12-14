/** Civil-day analytics windows in Belarus time (UTC+03, no DST). */
export type BusinessStatsPeriod = "today" | "yesterday" | "week" | "month" | "quarter" | "year" | "custom";
const MINSK_OFFSET_MS = 3 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
export function minskDateKey(at: Date): string {
  return new Date(at.getTime() + MINSK_OFFSET_MS).toISOString().slice(0, 10);
}
export function parseMinskDay(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [y, m, d] = value.split("-").map(Number);
  const utc = new Date(Date.UTC(y!, m! - 1, d!));
  if (utc.getUTCFullYear() !== y || utc.getUTCMonth() !== m! - 1 || utc.getUTCDate() !== d) return null;
  return new Date(utc.getTime() - MINSK_OFFSET_MS);
}
export function businessPublicationDayRange(
  period: Exclude<BusinessStatsPeriod, "custom">,
  now: Date = new Date(),
): { start: Date; end: Date } {
  const today = parseMinskDay(minskDateKey(now))!;
  const day = period === "yesterday" ? -1 : period === "week" ? -6 : period === "month" ? -29 : period === "quarter" ? -89 : period === "year" ? -364 : 0;
  const start = new Date(today.getTime() + day * DAY_MS);
  const end = period === "yesterday"
    ? new Date(today.getTime() - 1)
    : now;
  return { start, end };
}
/** A manually selected inclusive date range, bounded by publication creation and now. */
export function businessPublicationCustomRange(args: {
  from: string;
  to: string;
  publishedAt: Date;
  now?: Date;
}): { start: Date; end: Date } | null {
  const now = args.now ?? new Date();
  const startDay = parseMinskDay(args.from);
  const endDay = parseMinskDay(args.to);
  if (!startDay || !endDay || startDay > endDay || startDay > now) return null;
  const firstAllowed = args.publishedAt;
  const start = new Date(Math.max(startDay.getTime(), firstAllowed.getTime()));
  const end = new Date(Math.min(endDay.getTime() + DAY_MS - 1, now.getTime()));
  if (start > end) return null;
  return { start, end };
}

export const BUSINESS_STATS_PERIODS = [
  { id: "today", label: "Сегодня" }, { id: "yesterday", label: "Вчера" },
  { id: "week", label: "7 дней" }, { id: "month", label: "30 дней" },
  { id: "quarter", label: "90 дней" }, { id: "year", label: "Год" },
  { id: "custom", label: "Свой период" },
] as const;
export type BusinessStatsSelection = { period: BusinessStatsPeriod; from?: string; to?: string };
export const DEFAULT_BUSINESS_STATS_SELECTION: BusinessStatsSelection = { period: "week" };

export function businessStatsSearchParams(selection: BusinessStatsSelection): URLSearchParams {
  const params = new URLSearchParams({ period: selection.period });
  if (selection.period === "custom" && selection.from && selection.to) {
    params.set("from", selection.from); params.set("to", selection.to);
  }
  return params;
}

/** Same Minsk civil-day window for list and detail; no publication-specific clipping. */
export function resolveBusinessStatsRange(params: URLSearchParams, now = new Date()): {start: Date; end: Date} | null {
  const legacy: Record<string, BusinessStatsPeriod> = { today: "today", "7d": "week", "30d": "month", "90d": "quarter", "1y": "year" };
  const raw = params.get("period") ?? legacy[params.get("dateRange") ?? ""] ?? "week";
  if (!BUSINESS_STATS_PERIODS.some(item => item.id === raw)) return null;
  if (raw !== "custom") return businessPublicationDayRange(raw as Exclude<BusinessStatsPeriod, "custom">, now);
  const from = parseMinskDay(params.get("from") ?? "");
  const to = parseMinskDay(params.get("to") ?? "");
  if (!from || !to || from > to || to > now || to.getTime() - from.getTime() >= 366 * DAY_MS) return null;
  return { start: from, end: new Date(Math.min(to.getTime() + DAY_MS - 1, now.getTime())) };
}
