/** Default planning horizon, with an explicit extension for editorially tagged seasonal events. */
export const KUDA_DEFAULT_HORIZON_DAYS = 45;
export const KUDA_SEASONAL_HORIZON_DAYS = 90;
const DAY_MS = 86_400_000;

export type EventAvailability = {
  /** All remaining confirmed calendar days, not just the selected card window. */
  remainingDays: number;
  lastOccurrenceAt: Date;
  /** First confirmed occurrence within the requested date filter (if any). */
  nextOccurrenceAt: Date | null;
};

export function eventAvailabilityCoefficient(remainingDays: number | null, openEnded = false): number {
  if (openEnded) return 0.2;
  // A legacy cached next date alone is not evidence that there is only one day.
  if (remainingDays === null || remainingDays <= 0) return 0.6;
  if (remainingDays === 1) return 1;
  if (remainingDays <= 3) return 0.9;
  if (remainingDays <= 7) return 0.75;
  if (remainingDays <= 14) return 0.6;
  if (remainingDays <= 30) return 0.45;
  return 0.3;
}

/** Organic temporal relevance; only proximity depends on the selected date range. */
export function eventTemporalScore(input: {
  now: Date;
  rankStart?: Date;
  rankEnd?: Date;
  nextOccurrenceAt: Date | null;
  availability: EventAvailability | null;
  openEnded?: boolean;
  seasonal?: boolean;
}): number {
  const nowMs = input.now.getTime();
  const start = Math.max(nowMs, input.rankStart?.getTime() ?? nowMs);
  const end = input.rankEnd?.getTime() ?? Infinity;
  // If confirmed future sessions exist, do not replace them with a stale cached date.
  const next = (input.availability ? input.availability.nextOccurrenceAt : input.nextOccurrenceAt)?.getTime();
  if (next == null || !Number.isFinite(next) || next < start || next >= end) return 5;

  const daysUntil = (next - start) / DAY_MS;
  const proximity = daysUntil <= 14
    ? 60 - 2 * daysUntil
    : daysUntil <= 45
      ? 32 - (20 * (daysUntil - 14)) / 31
      : Math.max(2, 12 - (10 * (daysUntil - 45)) / 45);

  const coefficient = eventAvailabilityCoefficient(input.availability?.remainingDays ?? null, input.openEnded);
  const last = input.availability?.lastOccurrenceAt.getTime();
  const endingSoon = !input.openEnded && last != null && last >= nowMs && last < nowMs + 3 * DAY_MS ? 15 : 0;
  const seasonalBoost = input.seasonal && daysUntil > 14 ? 8 : 0;
  return Math.min(100, (proximity + 25) * coefficient + endingSoon + seasonalBoost);
}
