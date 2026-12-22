import { recordDiscoveryExposures } from "@/server/services/recommendations/RecommendationTraceService";
import { placeInTerritoryScopeWhere, resolveTerritoryScope } from "@/server/territory/territoryScope";
import { unstable_cache } from "next/cache";
import prisma from "@/lib/prisma";
import { getPublicPublishedOfferWhere } from "@/server/public/publicContentVisibility";
import { resolveTerritoryCityIds } from "@/server/territory/resolveTerritoryCityIds";
import { getDiscoveryRegionContext, isBoostForDiscoveryRegion } from "@/server/geo/boostRegionTargeting";
import { buildClassesDiscoveryWhere, getClassesDiscoveryFeed } from "@/server/discovery/classesDiscoveryFeed";
import { classesFacets, filterClasses, NO_CLASSES_FILTERS, type ClassesFilters, type FilterableClass } from "@/server/discovery/classesFilters";
import { GUEST_AUDIENCE, rankClasses, type ClassesAudience, type RankableClass } from "@/server/discovery/classesFamilyRanking";

/** Rank all public candidates, then load complete card details only for the 24 visible IDs.
 * The cache holds public signals only; the audience is applied after it, per request. */
export async function getClassesListingPage(
  cityId: string,
  citySlug: string,
  options: { page: number; chipSlug: string | null; chipTitleBySlug: Map<string, string>; free: boolean; priceMax: number | null; audience?: ClassesAudience; filters?: ClassesFilters },
) {
  const page = Number.isSafeInteger(options.page) && options.page > 0 ? options.page : 1;
  const pageSize = 24;
  const chipSlug = options.chipSlug === "all" ? null : options.chipSlug;
  const priceMax = options.free ? null : options.priceMax;
  const candidates = await unstable_cache(async (): Promise<Array<RankableClass & FilterableClass>> => {
    const now = new Date();
    const publicWhere = getPublicPublishedOfferWhere();
    const [scope, targetRegionId] = await Promise.all([resolveTerritoryScope(citySlug), getDiscoveryRegionContext(cityId, citySlug)]);
    const placeWhere = scope ? placeInTerritoryScopeWhere(scope.territoryIds) : { cityId };
    const publicWhereParts = (publicWhere.AND ?? []) as import("@prisma/client").Prisma.OfferWhereInput[];
    const where = buildClassesDiscoveryWhere({ publicWhereParts, cityId, placeWhere, targetRegionId, chipSlug, now, free: options.free, priceMax });
    const homeCityIds = scope ? await resolveTerritoryCityIds({ id: scope.territoryId, type: scope.type }) : [cityId];
    const select = {
      place: { select: { cityId: true } },
      id: true, publishedAt: true, agePolicy: true, ageMinMonths: true, ageMaxMonths: true, interestSlugs: true,
      classFormat: true, classLanguages: true, classDirections: true,
      boosts: { where: { startAt: { lte: now }, endAt: { gt: now } }, select: { id: true, isFreeDaily: true, purchaseRequestKey: true, targetRegionIds: true } },
    } as const;
    // Only ID, ranking signals and boost membership: never fetch full offer cards.
    const rows = await prisma.offer.findMany({ where, select }).catch((error: unknown) => {
      // Match the existing class-feed fallback for installations pending the
      // classChipSlugs migration. Never silently ignore unrelated DB failures.
      const msg = error instanceof Error ? error.message : String(error);
      if (!msg.includes("classChipSlugs") && !msg.includes("P2022")) throw error;
      const fallbackWhere = buildClassesDiscoveryWhere({
        publicWhereParts, cityId, placeWhere, targetRegionId, chipSlug: null, now,
        free: options.free, priceMax, skipChipSlugsSelect: true,
      });
      return prisma.offer.findMany({ where: fallbackWhere, select });
    });
    return rows.map((offer) => {
      const local = Boolean(offer.place?.cityId && homeCityIds.includes(offer.place.cityId));
      const boosts = offer.boosts.filter(boost => isBoostForDiscoveryRegion(boost, targetRegionId, local));
      return {
        id: offer.id,
        isPlaceless: offer.place === null,
        isPromoted: boosts.some(boost => !boost.isFreeDaily),
        isFreeBoosted: boosts.length > 0 && boosts.every(boost => boost.isFreeDaily),
        agePolicy: offer.agePolicy,
        ageMinMonths: offer.ageMinMonths,
        ageMaxMonths: offer.ageMaxMonths,
        interestSlugs: offer.interestSlugs,
        classFormat: offer.classFormat,
        classLanguages: offer.classLanguages,
        classDirections: offer.classDirections,
        publishedAt: offer.publishedAt?.toISOString() ?? null,
      };
    });
  }, ["classes-candidates-v4", cityId, citySlug, chipSlug ?? "", String(options.free), String(priceMax ?? "")], { revalidate: 60 })();

  const orderedIds = rankClasses(filterClasses(candidates, options.filters ?? NO_CLASSES_FILTERS), options.audience ?? GUEST_AUDIENCE, new Date()).map((offer) => offer.id);
  const total = orderedIds.length;
  const visibleIds = orderedIds.slice((page - 1) * pageSize, page * pageSize);
  const cards = visibleIds.length > 0
    ? await getClassesDiscoveryFeed(cityId, citySlug, {
        onlyIds: visibleIds, take: visibleIds.length, chipSlug,
        chipTitleBySlug: options.chipTitleBySlug, free: options.free, priceMax,
      })
    : [];
  const cardsById = new Map(cards.map((card) => [card.id, card]));
  const activities = visibleIds.flatMap((id) => {
      const card = cardsById.get(id);
      return card ? [card] : [];
    });
  await recordDiscoveryExposures(activities, cityId, citySlug, "classes", null, (page - 1) * pageSize);
  return {
    activities,
    facets: classesFacets(candidates, chipSlug),
    page, total, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}
