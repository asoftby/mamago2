import { recordDiscoveryExposures } from "@/server/services/recommendations/RecommendationTraceService";
import { composePromotedCards } from "@/lib/discovery/promotionComposition";
import { placeInTerritoryScopeWhere, resolveTerritoryScope } from "@/server/territory/territoryScope";
import { unstable_cache } from "next/cache";
import prisma from "@/lib/prisma";
import type { ActivityFormat } from "@prisma/client";
import { getPublicPublishedOfferWhere } from "@/server/public/publicContentVisibility";
import { resolveTerritoryCityIds } from "@/server/territory/resolveTerritoryCityIds";
import { getDiscoveryRegionContext, isBoostForDiscoveryRegion } from "@/server/geo/boostRegionTargeting";
import { buildPriceDistribution } from "@/server/discovery/priceDistribution";
import { buildClassesDiscoveryWhere, extractOfferDateRange, getClassesDiscoveryFeed } from "@/server/discovery/classesDiscoveryFeed";

/** Rank all public candidate IDs using the established boost/date/ID ordering,
 * then load complete card details only for the 24 visible IDs. */
export async function getClassesListingPage(
  cityId: string,
  citySlug: string,
  options: { page: number; chipSlug: string | null; chipTitleBySlug: Map<string, string>; free: boolean; priceMin?: number | null; priceMax: number | null; age: string[]; format?: ActivityFormat | null; topics?: string[] },
) {
  const page = Number.isSafeInteger(options.page) && options.page > 0 ? options.page : 1;
  const pageSize = 24;
  const chipSlug = options.chipSlug === "all" ? null : options.chipSlug;
  const priceMax = options.free ? null : options.priceMax;
  const priceMin = options.free ? null : (options.priceMin ?? null);
  const age = [...options.age].sort();
  const format = options.format ?? null;
  const topics = options.topics ?? [];
  const orderedIds = await unstable_cache(async () => {
    const now = new Date();
    const publicWhere = getPublicPublishedOfferWhere();
    const [scope, targetRegionId] = await Promise.all([resolveTerritoryScope(citySlug), getDiscoveryRegionContext(cityId, citySlug)]);
    const placeWhere = scope ? placeInTerritoryScopeWhere(scope.territoryIds) : { cityId };
    const publicWhereParts = (publicWhere.AND ?? []) as import("@prisma/client").Prisma.OfferWhereInput[];
    const where = buildClassesDiscoveryWhere({ publicWhereParts, cityId, placeWhere, targetRegionId, chipSlug, now, free: options.free, priceMin, priceMax, age, format, topics });
    const homeCityIds = scope ? await resolveTerritoryCityIds({ id: scope.territoryId, type: scope.type }) : [cityId];
    const select = {
      place: { select: { cityId: true } },
      id: true, dateFrom: true, dateTo: true, campSessions: true,
      boosts: { where: { startAt: { lte: now }, endAt: { gt: now } }, select: { id: true, isFreeDaily: true, purchaseRequestKey: true, targetRegionIds: true } },
    } as const;
    // Only ID, date signals and boost membership: never fetch full offer cards.
    const candidates = await prisma.offer.findMany({ where, select }).catch((error: unknown) => {
      // Match the existing class-feed fallback for installations pending the
      // classChipSlugs migration. Never silently ignore unrelated DB failures.
      const msg = error instanceof Error ? error.message : String(error);
      if (!msg.includes("classChipSlugs") && !msg.includes("P2022")) throw error;
      const fallbackWhere = buildClassesDiscoveryWhere({
        publicWhereParts, cityId, placeWhere, targetRegionId, chipSlug: null, now,
        free: options.free, priceMin, priceMax, age, format, topics, skipChipSlugsSelect: true,
      });
      return prisma.offer.findMany({ where: fallbackWhere, select });
    });
    return composePromotedCards(candidates.map((offer) => {
      const local = Boolean(offer.place?.cityId && homeCityIds.includes(offer.place.cityId));
      const boosts = offer.boosts.filter(boost => isBoostForDiscoveryRegion(boost, targetRegionId, local));
      return {
        id: offer.id,
        boosted: boosts.length > 0,
        isPromoted: boosts.some(boost => !boost.isFreeDaily),
        date: extractOfferDateRange(offer).dateStart ?? null,
      };
    }).sort((a, b) =>
      Number(b.boosted) - Number(a.boosted)
      || (b.date ? Date.parse(b.date) : 0) - (a.date ? Date.parse(a.date) : 0)
      || b.id.localeCompare(a.id)
    )).map((offer) => offer.id);
  }, ["classes-ranked-ids-v1", cityId, citySlug, chipSlug ?? "", String(options.free), String(priceMin ?? ""), String(priceMax ?? ""), age.join(","), format ?? "", topics.join(",")], { revalidate: 60 })();

  const total = orderedIds.length;
  const visibleIds = orderedIds.slice((page - 1) * pageSize, page * pageSize);
  const cards = visibleIds.length > 0
    ? await getClassesDiscoveryFeed(cityId, citySlug, {
        onlyIds: visibleIds, take: visibleIds.length, chipSlug,
        chipTitleBySlug: options.chipTitleBySlug, free: options.free, priceMin, priceMax, age, format, topics,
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
    page, total, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

/** For the filter window: how many classes match and how their prices spread (the price itself left out). */
export async function getClassesFacets(
  cityId: string,
  citySlug: string,
  options: { chipSlug: string | null; free: boolean; priceMin: number | null; priceMax: number | null; age: string[]; format: ActivityFormat | null; topics: string[] },
) {
  const now = new Date();
  const [scope, targetRegionId] = await Promise.all([resolveTerritoryScope(citySlug), getDiscoveryRegionContext(cityId, citySlug)]);
  const base = {
    publicWhereParts: (getPublicPublishedOfferWhere().AND ?? []) as import("@prisma/client").Prisma.OfferWhereInput[],
    cityId,
    placeWhere: scope ? placeInTerritoryScopeWhere(scope.territoryIds) : { cityId },
    targetRegionId,
    chipSlug: options.chipSlug === "all" ? null : options.chipSlug,
    age: options.age,
    format: options.format,
    topics: options.topics,
    now,
  };
  const [count, priced] = await Promise.all([
    prisma.offer.count({ where: buildClassesDiscoveryWhere({ ...base, free: options.free, priceMin: options.free ? null : options.priceMin, priceMax: options.free ? null : options.priceMax }) }),
    prisma.offer.findMany({
      where: { AND: [buildClassesDiscoveryWhere({ ...base, free: false, priceMax: null }), { priceMode: { in: ["FREE", "EXACT", "FROM", "RANGE"] }, priceFrom: { not: null } }] },
      select: { priceFrom: true },
    }),
  ]);
  return { count, price: buildPriceDistribution(priced.flatMap((row) => (row.priceFrom == null ? [] : [row.priceFrom]))) };
}
