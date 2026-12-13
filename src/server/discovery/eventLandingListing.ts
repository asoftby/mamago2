import { cache } from "react";
import type { ActivityMock } from "@/types/activity";
import { findCityBySlug } from "@/server/geo/findCityBySlug";
import { getActivePublicOccasions } from "@/lib/discovery/occasions";
import { applyEventLandingParams, type EventLanding } from "@/lib/discovery/eventLandings";
import { getCityTimeZone } from "@/lib/stories/getCityTimeZone";
import { paginateKudaFeed } from "@/lib/discovery/kudaListingPagination";
import {
  buildKudaEventFilters,
  loadKudaListingPage,
  parseListingPage,
  type KudaListingResult,
} from "./kudaListingPage";

const LANDING_CANDIDATE_CAP = 240;

export function resolveLandingEventFilters(
  landing: EventLanding,
  params: URLSearchParams,
  timeZone: string,
  now: Date,
  season: { startsAt: Date | null; endsAt: Date | null } | null,
  activeOccasionSlugs: ReadonlySet<string>,
) {
  const filters = { ...buildKudaEventFilters(params, activeOccasionSlugs, { timeZone, now }), dateRangeForCards: true };
  if (landing !== "new-year") return filters;
  if (!season?.startsAt || !season.endsAt || season.startsAt > now || season.endsAt < now) return null;
  const start = new Date(Math.max(season.startsAt.getTime(), filters.dateRange?.start.getTime() ?? -Infinity));
  // The occasion configuration uses an inclusive end. Session filters use a half-open range.
  const end = new Date(Math.min(season.endsAt.getTime() + 1, filters.dateRange?.end.getTime() ?? Infinity));
  if (end <= start) return null;
  return { ...filters, dateRange: { start, end }, includeNextOccurrenceWithoutSessions: true };
}

/** React request memoization shares the actual SSR result with generateMetadata. */
export const loadEventLanding = cache(async (citySlug: string, landing: EventLanding, query: string) => {
  if (citySlug === "belarus") return null;
  const city = await findCityBySlug(citySlug, {
    isActive: true,
    select: { id: true, slug: true },
  });
  if (!city) return null;

  const now = new Date();
  const occasionsWithWindows = landing === "new-year" ? await getActivePublicOccasions(now, true) : null;
  const season = occasionsWithWindows?.find(({ slug }) => slug === landing) ?? null;
  const activeOccasions = occasionsWithWindows?.map(({ slug, name }) => ({ slug, name })) ??
    await getActivePublicOccasions(now);
  const activeOccasionSlugs = new Set(activeOccasions.map(({ slug }) => slug));
  const params = applyEventLandingParams(new URLSearchParams(query), landing);
  const eventFilters = resolveLandingEventFilters(
    landing, params, getCityTimeZone(city.id), now, season, activeOccasionSlugs,
  );
  const page = parseListingPage(params.get("page"));
  const listing: KudaListingResult = eventFilters
    ? await loadKudaListingPage({
        cityId: city.id,
        citySlug: city.slug,
        userId: null,
        searchParams: params,
        page,
        activeOccasionSlugs,
        explicitTerritorySlug: params.get("explore") === "1" ? city.slug : null,
        eventFilters,
        candidatePoolCap: LANDING_CANDIDATE_CAP,
      })
    : { ...paginateKudaFeed<ActivityMock>({ primary: [], secondary: [], secondaryHeading: null }, page), pool: [] };

  return { city, activeOccasions, params, eventFilters, listing, outOfSeason: landing === "new-year" && !season };
});
