import "server-only";
import prisma from "@/lib/prisma";
import { selectPlaceRatingSummary, type PlaceRatingSummary } from "./placeRatingPolicy";

type GoogleRating = { googleRating: number | null; googleUserRatingsTotal: number | null };

/** Two queries for any number of places: cards in a list must not add one query per card. */
export async function getPlaceRatingSummaries(
  places: readonly (GoogleRating & { id: string })[],
): Promise<Map<string, PlaceRatingSummary | null>> {
  const ids = places.map((place) => place.id);
  if (ids.length === 0) return new Map();
  const [stats, native] = await prisma.$transaction([
    prisma.placeReview.groupBy({ by: ["placeId"], where: { placeId: { in: ids }, status: "PUBLISHED", source: "MAMAGO" }, orderBy: { placeId: "asc" }, _avg: { rating: true }, _count: { _all: true } }),
    prisma.feedbackPublicRatingSummary.findMany({ where: { targetType: "PLACE", targetId: { in: ids } } }),
  ]);
  const own = new Map(stats.map((row) => [row.placeId, {
    count: (row._count as { _all: number })._all, average: row._avg?.rating ?? 0,
  }]));
  const feedback = new Map(native.map((row) => [row.targetId, row]));
  return new Map(places.map(({ id, googleRating, googleUserRatingsTotal }) => {
    const reviews = own.get(id) ?? { count: 0, average: 0 };
    const extra = feedback.get(id);
    const count = reviews.count + (extra?.count ?? 0);
    const average = count ? (reviews.average * reviews.count + (extra?.sum ?? 0)) / count : null;
    return [id, selectPlaceRatingSummary({ mamagoAverage: average, mamagoCount: count, googleRating, googleUserRatingsTotal })];
  }));
}

export async function getPlaceRatingSummary(placeId: string, google: GoogleRating): Promise<PlaceRatingSummary | null> {
  return (await getPlaceRatingSummaries([{ id: placeId, ...google }])).get(placeId) ?? null;
}
