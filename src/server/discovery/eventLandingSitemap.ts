import type { MetadataRoute } from "next";
import prisma from "@/lib/prisma";
import { publicDiscoveryOccasionWhere } from "@/lib/discovery/occasionUtils";
import { applyEventLandingParams, EVENT_LANDING_SLUGS, eventLandingPath } from "@/lib/discovery/eventLandings";
import { getCityTimeZone } from "@/lib/stories/getCityTimeZone";
import { activityInExactCitiesWhere } from "./activityInCityWhere";
import { buildEventRuntimeWhere } from "./eventFilterSemantics";
import { getPublicListingActivityWhere } from "@/server/public/publicContentVisibility";
import { listBlockedEventLandingAddresses } from "./eventLandingAddresses";
import { resolveLandingEventFilters } from "./eventLandingListing";

type SitemapCity = { id: string; slug: string };

export async function listEventLandingSitemapEntries(
  cities: SitemapCity[],
  baseUrl: string,
  now = new Date(),
  db: Pick<typeof prisma, "occasion" | "activity" | "$queryRaw"> = prisma,
): Promise<MetadataRoute.Sitemap> {
  const cityById = new Map(cities.map((city) => [city.id, city]));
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
  const entries = await Promise.all(EVENT_LANDING_SLUGS.map(async (landing) => {
    const params = applyEventLandingParams(new URLSearchParams(), landing);
    const filters = resolveLandingEventFilters(landing, params, timeZone, now, season, activeSlugs);
    if (!filters) return [];

    // A conservative sample of upcoming local events. One bounded projection per
    // landing, independent of city count. Regional/advertising fallback alone does
    // not qualify a city for sitemap discovery.
    const matches = await db.activity.findMany({
      where: {
        type: "EVENT",
        agePolicy: { not: "ADULT_ONLY" },
        AND: [
          getPublicListingActivityWhere(now),
          activityInExactCitiesWhere([...cityById.keys()]),
          ...buildEventRuntimeWhere(filters, now),
        ],
      },
      select: { cityId: true, place: { select: { cityId: true } }, venue: { select: { cityId: true } } },
      orderBy: [{ nextOccurrenceAt: { sort: "asc", nulls: "last" } }, { id: "asc" }],
      take: 240,
    });
    const populatedCityIds = new Set(matches.map((event) => event.venue?.cityId ?? event.place?.cityId ?? event.cityId));
    return [...populatedCityIds].flatMap((id): MetadataRoute.Sitemap => {
      const city = id && cityById.get(id);
      if (!city) return [];
      const path = eventLandingPath(city.slug, landing);
      return blockedPaths.has(path) ? [] : [{
        url: `${baseUrl}${path}`,
        changeFrequency: "daily",
        priority: 0.75,
      }];
    });
  }));
  return entries.flat();
}
