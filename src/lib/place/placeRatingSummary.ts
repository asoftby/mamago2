import "server-only";
import prisma from "@/lib/prisma";
import { selectPlaceRatingSummary, type PlaceRatingSummary } from "./placeRatingPolicy";

export async function getPlaceRatingSummary(placeId: string, google: { googleRating: number | null; googleUserRatingsTotal: number | null }): Promise<PlaceRatingSummary | null> {
  const [stats, native] = await prisma.$transaction([
    prisma.placeReview.aggregate({ where: { placeId, status: "PUBLISHED", source: "MAMAGO" }, _avg: { rating: true }, _count: true }),
    prisma.feedbackPublicRatingSummary.findUnique({ where: { targetType_targetId: { targetType: "PLACE", targetId: placeId } } }),
  ]);
  const count = stats._count + (native?.count ?? 0);
  const average = count ? ((stats._avg.rating ?? 0) * stats._count + (native?.sum ?? 0)) / count : null;
  return selectPlaceRatingSummary({ mamagoAverage: average, mamagoCount: count, ...google });
}
