import { cache } from "react";
import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { REVIEW_TARGET_TYPES } from "@/lib/feedback/reviewTarget";

/** Публичные отзывы, которые попадают в очередь модерации (место, событие, предложение). */
export const moderatedPublicReviewWhere = {
  publicationConsentAt: { not: null },
  phoneVerifiedAt: { not: null },
  rating: { gte: 1, lte: 5 },
  publicTargetType: { in: [...REVIEW_TARGET_TYPES] },
} satisfies Prisma.FeedbackReviewWhereInput;

/** Все отзывы на модерации: старая таблица отзывов о местах и новые публичные отзывы. */
export async function countPendingReviews(): Promise<number> {
  const [placeReviews, publicReviews] = await Promise.all([
    prisma.placeReview.count({ where: { status: "PENDING" } }),
    prisma.feedbackReview.count({ where: { ...moderatedPublicReviewWhere, status: "PENDING" } }),
  ]);
  return placeReviews + publicReviews;
}

/** Счётчик для меню админки: при сбое базы меню остаётся рабочим. */
export const getReviewsPendingCount = cache(async function getReviewsPendingCount(): Promise<number> {
  try {
    return await countPendingReviews();
  } catch (error) {
    console.error("Failed to get reviews pending count:", error);
    return 0;
  }
});
