import "server-only";
import { prisma } from "@/lib/prisma";
import { PUBLIC_REVIEW_KEY, type ReviewTargetType } from "@/lib/feedback/reviewTarget";
import { experienceSentimentToValue, legacyStarsToFeedbackValue } from "@/lib/feedback/model";
import { createHash } from "node:crypto";
import { planScopeFor } from "@/server/family/familyAccess";
import type { FeedbackReview, Prisma } from "@prisma/client";

export class LegacyPlaceReviewExists extends Error {}

export async function visibleReviewPlan(tx: Prisma.TransactionClient, userId: string, planItemId: string) {
  const scope = await planScopeFor(userId, tx);
  return tx.planItem.findFirst({
    where: { id: planItemId, ...scope },
    select: { activityId: true, offerId: true, placeId: true, familyId: true },
  });
}

// One public rating per adult and publication, regardless of repeated visits or entry point.
// This dedicated reaction is never used for personalization or public emoji aggregates.
export async function submitPublicReview(tx: Prisma.TransactionClient, input: {
  user: { id: string; displayName: string | null; email: string; phoneVerifiedAt: Date };
  target: { type: ReviewTargetType; id: string };
  rating: number; text: string; visit?: { sentiment: "LIKE" | "NEUTRAL" | "DISLIKE"; familyId: string | null };
  /** Заявка завершена организатором: визит подтверждён не только словами родителя. */
  visitCompleted?: boolean;
}) {
  const { user, target, rating, text, visit, visitCompleted } = input;
  if (target.type === "PLACE") {
    const sourceReviewId = `user:${createHash("sha256").update(user.id).digest("hex")}`;
    const legacy = await tx.placeReview.findFirst({ where: { placeId: target.id, source: "MAMAGO", OR: [{ sourceReviewId }, { sourceReviewId: null, authorName: user.displayName || user.email }] }, select: { id: true } });
    if (legacy) throw new LegacyPlaceReviewExists();
  }
  const reaction = await tx.feedbackReaction.upsert({
    where: { actorKey_targetType_targetId_occurrenceKey: { actorKey: `user:${user.id}`, targetType: target.type, targetId: target.id, occurrenceKey: PUBLIC_REVIEW_KEY } },
    create: { actorKey: `user:${user.id}`, userId: user.id, targetType: target.type, targetId: target.id, occurrenceKey: PUBLIC_REVIEW_KEY, value: visit ? experienceSentimentToValue(visit.sentiment) : legacyStarsToFeedbackValue(rating), visitStatus: visitCompleted ? "VERIFIED" : visit ? "SELF_REPORTED" : "NONE", source: visit ? "PLAN" : "CARD", isPublicEligible: false },
    update: {}, select: { id: true },
  });
  const existing = await tx.feedbackReview.findUnique({ where: { reactionId: reaction.id } });
  // Check the persisted content even after a concurrent resubmission wins the update.
  function result(review: FeedbackReview) {
    const matches = review.publicationConsentAt !== null &&
      (review.status === "PENDING" || review.status === "PUBLISHED") &&
      review.rating === rating && review.text === text;
    return { ...review, conflict: !matches };
  }
  if (existing?.publicationConsentAt && existing.status !== "REJECTED") return result(existing);
  const data = { rating, text, status: "PENDING" as const, publicTargetType: target.type, publicTargetId: target.id, publicationConsentAt: new Date(), phoneVerifiedAt: user.phoneVerifiedAt, moderatedAt: null, moderatedById: null, rejectionReason: null, businessReply: null, businessReplyStatus: null };
  if (existing) {
    await tx.feedbackReview.updateMany({ where: { id: existing.id, updatedAt: existing.updatedAt, OR: [{ publicationConsentAt: null }, { status: "REJECTED" }] }, data });
    return result(await tx.feedbackReview.findUniqueOrThrow({ where: { id: existing.id } }));
  }
  return result(await tx.feedbackReview.create({ data: { reactionId: reaction.id, ...data } }));
}

export async function loadRatingSummaries(type: ReviewTargetType, ids: string[]) {
  if (!ids.length) return new Map<string, { rating: number; reviewsCount: number }>();
  const rows = await prisma.feedbackPublicRatingSummary.findMany({ where: { targetType: type, targetId: { in: ids }, count: { gte: 5 } } });
  return new Map(rows.map(row => [row.targetId, { rating: row.sum / row.count, reviewsCount: row.count }]));
}
