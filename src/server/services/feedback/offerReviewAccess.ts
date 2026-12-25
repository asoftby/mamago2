import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { PUBLIC_REVIEW_KEY } from "@/lib/feedback/reviewTarget";

/**
 * Единственное правило, кто может писать отзыв о предложении: родитель, чью заявку подтвердил
 * организатор. Если у записи есть дата, она уже должна наступить.
 */
export function reviewableOfferBookingWhere(userId: string, now = new Date()): Prisma.BookingRequestWhereInput {
  const startedOrUndated = (["startsAt", "requestedDate", "campShiftDateFrom"] as const)
    .map((field) => ({ OR: [{ [field]: null }, { [field]: { lte: now } }] }));
  return { userId, offerId: { not: null }, status: { in: ["CONFIRMED", "COMPLETED"] }, AND: startedOrUndated };
}

export async function canReviewOffer(tx: Prisma.TransactionClient, userId: string, offerId: string): Promise<boolean> {
  return Boolean(await tx.bookingRequest.findFirst({
    where: { AND: [reviewableOfferBookingWhere(userId), { offerId }] }, select: { id: true },
  }));
}

export async function loadReviewableOfferIds(userId: string, offerIds: readonly string[]): Promise<Set<string>> {
  if (offerIds.length === 0) return new Set();
  const rows = await prisma.bookingRequest.findMany({
    where: { AND: [reviewableOfferBookingWhere(userId), { offerId: { in: [...new Set(offerIds)] } }] },
    distinct: ["offerId"], select: { offerId: true },
  });
  return new Set(rows.flatMap((row) => row.offerId ?? []));
}

export type OwnOfferReview = { status: "PENDING" | "PUBLISHED" | "REJECTED" | null; rejectionReason: string | null };

/**
 * Заявка → состояние отзыва. Отзыв один на предложение, поэтому при нескольких заявках
 * форма показывается только у самой новой подходящей.
 */
export async function loadBookingReviewStates(userId: string, bookingIds: readonly string[]): Promise<Map<string, OwnOfferReview>> {
  if (bookingIds.length === 0) return new Map();
  const bookings = await prisma.bookingRequest.findMany({
    where: { AND: [reviewableOfferBookingWhere(userId), { id: { in: [...bookingIds] } }] },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { id: true, offerId: true },
  });
  const byOffer = new Map<string, string>();
  for (const { id, offerId } of bookings) if (offerId && !byOffer.has(offerId)) byOffer.set(offerId, id);
  if (byOffer.size === 0) return new Map();
  const reviews = await prisma.feedbackReview.findMany({
    where: {
      publicationConsentAt: { not: null },
      reaction: { userId, occurrenceKey: PUBLIC_REVIEW_KEY, targetType: "OFFER", targetId: { in: [...byOffer.keys()] } },
    },
    select: { status: true, rejectionReason: true, reaction: { select: { targetId: true } } },
  });
  const own = new Map(reviews.map((review) => [review.reaction.targetId, review]));
  return new Map([...byOffer].map(([offerId, bookingId]) => {
    const review = own.get(offerId);
    return [bookingId, {
      status: review && review.status !== "DRAFT" ? review.status : null,
      rejectionReason: review?.rejectionReason ?? null,
    }];
  }));
}
