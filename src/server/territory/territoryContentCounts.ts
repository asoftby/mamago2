import { hasFullPublicReleaseScope } from "@/lib/config/publicReleaseScope";
import { ActivityType } from "@prisma/client";
import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import {
  getPublicListingActivityWhere,
  getPublicPublishedArticleWhere,
  getReleaseScopedPublicOfferWhere,
  getPublicPublishedPlaceWhere,
  getPublicRouteIndexWhere,
} from "@/server/public/publicContentVisibility";
import { getPublicBirthdayOfferWhere } from "@/server/birthday/birthdayOfferVisibility";
import { buildClassesMembershipWhere } from "@/server/discovery/classesMembership";

/** Published content a territory holds, per product section. */
export type TerritorySectionCounts = {
  events: number;
  /** «Занятия»: the classes feed pool — regular and one-off classes (see buildClassesMembershipWhere). */
  classes: number;
  /** «Праздник»: the birthday feed pool (see getPublicBirthdayOfferWhere). */
  birthday: number;
  places: number;
  /** Public place visits, camps and untyped legacy EVENT offers, which no section feed counts. */
  offers: number;
  routes: number;
  articles: number;
};

export const EMPTY_SECTION_COUNTS: TerritorySectionCounts = {
  events: 0, classes: 0, birthday: 0, places: 0, offers: 0, routes: 0, articles: 0,
};

export function totalSectionCounts(counts: TerritorySectionCounts): number {
  return counts.events + counts.classes + counts.birthday + counts.places + counts.offers + counts.routes + counts.articles;
}

export function addSectionCounts(a: TerritorySectionCounts, b: TerritorySectionCounts): TerritorySectionCounts {
  return {
    events: a.events + b.events, classes: a.classes + b.classes, birthday: a.birthday + b.birthday, places: a.places + b.places,
    offers: a.offers + b.offers, routes: a.routes + b.routes, articles: a.articles + b.articles,
  };
}

/** Place visits, camps and untyped legacy EVENT offers: public offers that no section feed counts. */
const OFFERS_OUTSIDE_SECTION_FEEDS: Prisma.OfferWhereInput = {
  OR: [
    { productType: { in: ["PLACE_VISIT", "CAMP"] } },
    { productType: null, campProgramType: { not: null } },
    { kind: "EVENT", productType: null },
  ],
};

export type TerritoryCountsDb = Pick<typeof prisma, "activity" | "place" | "offer" | "route" | "article">;

/** Same shape as `activityInCityWhere` (kuda feed), keyed by territoryId. */
function activityInTerritory(territoryId: string): Prisma.ActivityWhereInput {
  return { OR: [{ territoryId }, { place: { territoryId } }, { venue: { territoryId } }] };
}

/** Article belongs to a territory through its main city/region or any additional geography target. */
function articleInTerritory(territoryId: string): Prisma.ArticleWhereInput {
  return {
    OR: [
      { territoryId },
      { regionTerritoryId: territoryId },
      { additionalGeographyTargets: { some: { OR: [{ territoryId }, { regionTerritoryId: territoryId }] } } },
    ],
  };
}

/**
 * Counts what each territory itself holds (not its children). Uses the mirrored `territoryId`
 * columns, so it keeps working unchanged after the read switch.
 */
export async function countPublicContentForTerritory(
  territoryId: string,
  db: TerritoryCountsDb = prisma,
): Promise<TerritorySectionCounts> {
  // Predicates mirror the section feeds: kuda = EVENT activities (kudaDiscoveryFeed),
  // classes = regular and one-off classes (classesDiscoveryFeed); both on top of the public visibility predicates.
  const listing = (getPublicListingActivityWhere().AND ?? []) as Prisma.ActivityWhereInput[];
  const publicOffers = getReleaseScopedPublicOfferWhere();
  const fullScope = hasFullPublicReleaseScope();
  const [events, classes, birthday, places, offers, routes, articles] = await Promise.all([
    db.activity.count({ where: { AND: [{ type: ActivityType.EVENT }, ...listing, activityInTerritory(territoryId)] } }),
    fullScope
      ? db.offer.count({ where: { AND: [publicOffers, buildClassesMembershipWhere(new Date()), { place: { territoryId } }] } })
      : Promise.resolve(0),
    fullScope
      ? db.offer.count({ where: getPublicBirthdayOfferWhere("", [territoryId]) })
      : Promise.resolve(0),
    db.place.count({ where: { territoryId, AND: getPublicPublishedPlaceWhere().AND } }),
    db.offer.count({ where: { AND: [publicOffers, ...(fullScope ? [OFFERS_OUTSIDE_SECTION_FEEDS] : []), { place: { territoryId } }] } }),
    db.route.count({ where: { AND: [getPublicRouteIndexWhere(), { territoryId }] } }),
    db.article.count({ where: { AND: [getPublicPublishedArticleWhere(), articleInTerritory(territoryId)] } }),
  ]);
  return { events, classes, birthday, places, offers, routes, articles };
}

/** National articles (geoScope COUNTRY) belong to the country territory. */
export async function countNationalArticles(db: TerritoryCountsDb = prisma): Promise<number> {
  return db.article.count({ where: { AND: [getPublicPublishedArticleWhere(), { geoScope: "COUNTRY" }] } });
}

const CACHE_TTL_MS = 5 * 60 * 1000;
let cache: { fullScope: boolean; at: number; value: Map<string, TerritorySectionCounts> } | null = null;

export function invalidateTerritoryContentCountsCache(): void {
  cache = null;
}

/** Counts for the given city/region territories, cached in memory for 5 minutes. */
export async function countPublicContentByTerritory(
  territoryIds: readonly string[],
  db: TerritoryCountsDb = prisma,
): Promise<Map<string, TerritorySectionCounts>> {
  if (cache && cache.fullScope === hasFullPublicReleaseScope() && Date.now() - cache.at < CACHE_TTL_MS && territoryIds.every((id) => cache!.value.has(id))) {
    return cache.value;
  }
  const entries = await Promise.all(
    territoryIds.map(async (id) => [id, await countPublicContentForTerritory(id, db)] as const),
  );
  const value = new Map(entries);
  cache = { fullScope: hasFullPublicReleaseScope(), at: Date.now(), value };
  return value;
}
