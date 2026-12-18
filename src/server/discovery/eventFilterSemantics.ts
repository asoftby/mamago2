import type { Prisma } from "@prisma/client";
import { publicDiscoveryOccasionWhere } from "@/lib/discovery/occasionUtils";
import { addDateKeyDays, weekdayFromDateKey, zonedDateKey, zonedDayRange } from "@/lib/stories/ranges";
import type { DateRange } from "@/lib/stories/types";
import { DEFAULT_TZ } from "@/server/geo/geoConstants";
export { EVENT_EXECUTABLE_FILTER_KEYS, isExecutableEventFilterKey } from "@/lib/discovery/executableFilterRegistry";
export type { EventExecutableFilterKey } from "@/lib/discovery/executableFilterRegistry";

export type EventDateSelection = {
  preset?: "TODAY" | "TOMORROW" | "WEEKEND" | null;
  from?: string | null;
  to?: string | null;
};

function isDateKey(value: string | null | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const check = new Date(Date.UTC(year!, month! - 1, day!, 12));
  return check.toISOString().slice(0, 10) === value;
}

export function resolveEventDateRange(
  selection: EventDateSelection,
  now: Date = new Date(),
  timeZone: string = DEFAULT_TZ,
): DateRange | null {
  const todayKey = zonedDateKey(now, timeZone);

  if (selection.preset === "TODAY") return zonedDayRange(todayKey, 1, timeZone);
  if (selection.preset === "TOMORROW") {
    return zonedDayRange(addDateKeyDays(todayKey, 1), 1, timeZone);
  }
  if (selection.preset === "WEEKEND") {
    const weekday = weekdayFromDateKey(todayKey);
    if (weekday === 6) return zonedDayRange(todayKey, 2, timeZone);
    if (weekday === 0) return zonedDayRange(todayKey, 1, timeZone);
    return zonedDayRange(addDateKeyDays(todayKey, 6 - weekday), 2, timeZone);
  }

  if (!isDateKey(selection.from)) return null;
  const endKey = isDateKey(selection.to) && selection.to >= selection.from
    ? addDateKeyDays(selection.to, 1)
    : addDateKeyDays(selection.from, 1);
  return {
    start: zonedDayRange(selection.from, 1, timeZone).start,
    end: zonedDayRange(endKey, 1, timeZone).start,
  };
}

export type EventRuntimeFilters = {
  categorySlugs?: string[];
  genreSlugs?: string[];
  occasionSlug?: string | null;
  dateRange: DateRange | null;
  /** Keep legacy events with a next occurrence but no materialized sessions. */
  includeNextOccurrenceWithoutSessions?: boolean;
  /** Landing cards show only sessions from the selected period. */
  dateRangeForCards?: boolean;
  free: boolean;
  priceMin?: number | null;
  priceMax?: number | null;
  districtId: string | null;
  metroId: string | null;
  adultOnly: boolean;
};

export function buildEffectivePlaceDistrictWhere(districtId: string): Prisma.PlaceWhereInput {
  return {
    OR: [
      { districtManualId: districtId },
      { districtManualId: null, districtAutoId: districtId },
    ],
  };
}

export function buildEffectivePlaceMetroWhere(metroId: string): Prisma.PlaceWhereInput {
  return {
    OR: [
      { metroManualId: metroId },
      { metroManualId: null, metroAutoId: metroId },
    ],
  };
}

/**
 * FREE is the canonical publication price mode. Legacy imported events can
 * retain UNKNOWN despite explicit 0 BYN + "бесплатно" in their public card.
 * Admit that narrow, unambiguous legacy state; never treat an UNKNOWN zero
 * placeholder without an explicit free label as a free offer.
 */
export function buildFreeEventWhere(): Prisma.ActivityWhereInput {
  return {
    OR: [
      { priceMode: "FREE" },
      {
        priceMode: "UNKNOWN",
        priceFrom: 0,
        priceText: { in: ["бесплатно", "free"], mode: "insensitive" },
      },
    ],
  };
}

/** The in-memory FREE facet must match buildFreeEventWhere's strict legacy rule. */
export function matchesPublicFreePrice(input: {
  priceMode: string;
  priceFrom: number | null;
  priceText: string | null;
}): boolean {
  return input.priceMode === "FREE" || (
    input.priceMode === "UNKNOWN" &&
    input.priceFrom === 0 &&
    ["бесплатно", "free"].includes((input.priceText ?? "").toLowerCase())
  );
}

const NUMERIC_PRICE_MODES = ["FREE", "EXACT", "FROM", "RANGE"] as const;

export function matchesCanonicalStartingPrice(
  input: { priceMode: string; priceFrom: number | null },
  priceMax: number | null,
): boolean {
  if (priceMax == null) return true;
  return NUMERIC_PRICE_MODES.includes(input.priceMode as (typeof NUMERIC_PRICE_MODES)[number])
    && input.priceFrom != null
    && input.priceFrom <= priceMax;
}

function normalizedFreeText(priceText: string | null | undefined): boolean {
  const text = (priceText ?? "").trim().toLowerCase();
  return text === "бесплатно" || text === "free";
}

/**
 * Single canonical check for "is this Activity free" — used by both the
 * public discovery free-filter and the HomeStoryItem projection sync.
 * Free when priceFrom=0, scheduleJson.pricingMode="free", or priceText
 * normalizes to "бесплатно"/"free" (the wizard clears priceFrom on the
 * free pricing mode, so priceFrom alone under-detects legit free events).
 */
export function isStructuredFreeEvent(input: {
  priceFrom: number | null;
  priceText?: string | null;
  scheduleJson?: unknown;
}): boolean {
  if (input.priceFrom === 0) return true;
  if (normalizedFreeText(input.priceText)) return true;
  if (!input.scheduleJson || typeof input.scheduleJson !== "object") return false;
  return (input.scheduleJson as { pricingMode?: unknown }).pricingMode === "free";
}

/** Selected date ranges must never re-admit sessions that have already started.
 * Reuse the same cutoff for filtering and temporal ranking.
 * Future dates still start at their requested local-day boundary.
 */
export function effectiveEventSessionStart(dateRange: DateRange | null, now: Date): Date {
  return dateRange && dateRange.start > now ? dateRange.start : now;
}

export function buildEventRuntimeWhere(
  filters: EventRuntimeFilters,
  now: Date = new Date(),
): Prisma.ActivityWhereInput[] {
  const parts: Prisma.ActivityWhereInput[] = [];
  const categorySlugs = filters.categorySlugs ?? [];
  const genreSlugs = filters.genreSlugs ?? [];
  if (categorySlugs.length > 0) {
    parts.push({ eventCategory: { is: { slug: { in: categorySlugs } } } });
  }
  if (genreSlugs.length > 0) {
    parts.push({ genreSlugs: { hasSome: genreSlugs } });
  }
  // Only explicitly linked events qualify: no title keyword guessing.
  if (filters.occasionSlug) {
    parts.push({
      occasionLinks: { some: { occasion: { ...publicDiscoveryOccasionWhere(now), slug: filters.occasionSlug } } },
    });
  }
  if (filters.dateRange) {
    const start = effectiveEventSessionStart(filters.dateRange, now);
    const sessionMatch: Prisma.ActivityWhereInput = {
      sessions: { some: { startsAt: { gte: start, lt: filters.dateRange.end }, withdrawnAt: null } },
    };
    parts.push(filters.includeNextOccurrenceWithoutSessions
      ? { OR: [
          sessionMatch,
          { sessions: { none: {} }, nextOccurrenceAt: { gte: start, lt: filters.dateRange.end } },
        ] }
      : sessionMatch);
  }
  if (filters.free) parts.push(buildFreeEventWhere());
  else if (filters.priceMin != null || filters.priceMax != null) {
    parts.push({
      priceMode: { in: [...NUMERIC_PRICE_MODES] },
      priceFrom: {
        ...(filters.priceMin != null ? { gte: filters.priceMin } : {}),
        ...(filters.priceMax != null ? { lte: filters.priceMax } : {}),
      },
    });
  }
  if (filters.districtId) {
    parts.push({ place: { is: buildEffectivePlaceDistrictWhere(filters.districtId) } });
  }
  if (filters.metroId) {
    parts.push({ place: { is: buildEffectivePlaceMetroWhere(filters.metroId) } });
  }
  if (filters.adultOnly) parts.push({ agePolicy: "ADULT_ONLY" });
  return parts;
}
