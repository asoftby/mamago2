import type { MetadataRoute } from "next";
import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { publicDiscoveryOccasionWhere } from "@/lib/discovery/occasionUtils";
import { applyEventLandingParams, EVENT_LANDING_SLUGS, eventLandingPath } from "@/lib/discovery/eventLandings";
import { getCityTimeZone } from "@/lib/stories/getCityTimeZone";
import { buildEventRuntimeWhere } from "./eventFilterSemantics";
import { getPublicListingActivityWhere } from "@/server/public/publicContentVisibility";
import { listBlockedEventLandingAddresses } from "./eventLandingAddresses";
import { resolveLandingEventFilters } from "./eventLandingListing";

type SitemapCity = { id: string; slug: string };

export async function listEventLandingSitemapEntries(
  cities: SitemapCity[],
  baseUrl: string,
  now = new Date(),
  db: Pick<typeof prisma, "occasion" | "activity" | "place" | "eventVenue" | "$queryRaw"> = prisma,
): Promise<MetadataRoute.Sitemap> {
  if (!cities.length) return [];

  const [season, blocked] = await Promise.all([
    db.occasion.findFirst({
      where: { ...publicDiscoveryOccasionWhere(now), slug: "new-year" },
      select: { startsAt: true, endsAt: true },
    }),
    listBlockedEventLandingAddresses(cities.map(({ slug }) => slug), db),
  ]);
  const blockedPaths = new Set(blocked.map(({ city, landing }) => eventLandingPath(city, landing)));
  // Public City is currently Belarus-only and getCityTimeZone resolves a shared calendar.
  const timeZone = getCityTimeZone(cities[0]!.id);
  const activeSlugs = new Set(season ? ["new-year"] : []);
  const entries: MetadataRoute.Sitemap = [];
  for (const landing of EVENT_LANDING_SLUGS) {
    const params = applyEventLandingParams(new URLSearchParams(), landing);
    const filters = resolveLandingEventFilters(landing, params, timeZone, now, season, activeSlugs);
    if (!filters) continue;

    const eligibleCities = cities.filter(({ slug }) => !blockedPaths.has(eventLandingPath(slug, landing)));
    const cityIds = eligibleCities.map(({ id }) => id);
    if (!cityIds.length) continue;

    const activityWhere: Prisma.ActivityWhereInput = {
      type: "EVENT",
      agePolicy: { not: "ADULT_ONLY" },
      AND: [getPublicListingActivityWhere(now), ...buildEventRuntimeWhere(filters, now)],
    };
    // Same physical-city precedence as activityInExactCitiesWhere: venue > place > activity.
    // Group in the database, not over a sample of event rows. Each projection has at
    // most one row per eligible city, even if a single city has millions of events.
    const withoutVenueCity: Prisma.ActivityWhereInput = {
      OR: [{ venue: null }, { venue: { cityId: null } }],
    };
    const withoutPlaceCity: Prisma.ActivityWhereInput = {
      OR: [{ placeId: null }, { place: { cityId: null } }],
    };
    // Bound concurrency to three queries; no query per city and no raw duplicate of
    // the shared Prisma visibility/date/occasion predicates.
    const [venues, places, direct] = await Promise.all([
      db.eventVenue.groupBy({
        by: ["cityId"],
        where: { cityId: { in: cityIds }, activity: { is: activityWhere } },
      }),
      db.place.groupBy({
        by: ["cityId"],
        where: {
          cityId: { in: cityIds },
          activities: { some: { AND: [activityWhere, withoutVenueCity] } },
        },
      }),
      db.activity.groupBy({
        by: ["cityId"],
        where: {
          cityId: { in: cityIds },
          AND: [activityWhere, withoutVenueCity, withoutPlaceCity],
        },
      }),
    ]);
    const populatedCityIds = new Set([...venues, ...places, ...direct].map(({ cityId }) => cityId));
    for (const city of eligibleCities) {
      if (!populatedCityIds.has(city.id)) continue;
      entries.push({
        url: `${baseUrl}${eventLandingPath(city.slug, landing)}`,
        changeFrequency: "daily",
        priority: 0.75,
      });
    }
  }
  return entries;
}
