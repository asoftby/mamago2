import "server-only";
import { prisma } from "@/lib/prisma";
import { MIN_PUBLIC_FEEDBACK_COUNT } from "@/lib/feedback/model";
import type { ReviewTargetType } from "@/lib/feedback/reviewTarget";

export async function loadPublicReviews(targetType: ReviewTargetType, targetId: string) {
  const summary = await prisma.feedbackPublicRatingSummary.findUnique({ where: { targetType_targetId: { targetType, targetId } } });
  // The overwhelmingly common empty case needs only one primary-key lookup.
  const rows = summary?.count ? await prisma.feedbackReview.findMany({ where: { status: "PUBLISHED", publicationConsentAt: { not: null }, phoneVerifiedAt: { not: null }, rating: { gte: 1, lte: 5 }, publicTargetType: targetType, publicTargetId: targetId }, take: 20, orderBy: [{ moderatedAt: "desc" }, { id: "desc" }], select: { id: true, rating: true, text: true, moderatedAt: true, businessReply: true, businessReplyStatus: true } }) : [];
  return {
    count: summary?.count ?? 0, sum: summary?.sum ?? 0,
    average: summary && summary.count >= MIN_PUBLIC_FEEDBACK_COUNT ? summary.sum / summary.count : null,
    reviews: rows.flatMap(row => row.rating == null ? [] : [{ id: row.id, rating: row.rating, text: row.text, businessReply: row.businessReplyStatus === "PUBLISHED" ? row.businessReply : null, date: row.moderatedAt?.toISOString() ?? "" }]),
  };
}
