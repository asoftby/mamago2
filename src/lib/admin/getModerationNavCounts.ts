import { cache } from "react";
import prisma from "@/lib/prisma";
import { MODERATION_PENDING_EVENT_WHERE } from "./queuePredicates";
import { countPendingReviews } from "./getReviewsPendingCount";
import type { ModerationNavCounts } from "@/lib/admin/moderationSidebarConfig";

/**
 * Агрегирует счётчики для бейджа «Очередь» и детальную разбивку.
 * queueTotal = всё, что показывает очередь: места, правки мест, события, предложения,
 * правки предложений и отзывы в статусе PENDING.
 */
export const getModerationNavCounts = cache(async function getModerationNavCounts(): Promise<ModerationNavCounts> {
  const [pendingPlaces, pendingRevisions, eventsPending, offersPending, offerRevisions, reviews] =
    await Promise.all([
      prisma.place.count({ where: { status: "PENDING" } }),
      prisma.placeRevision.count({ where: { status: "PENDING" } }),
      prisma.activity.count({ where: MODERATION_PENDING_EVENT_WHERE }),
      prisma.offer.count({ where: { status: "PENDING" } }),
      prisma.offerRevision.count({ where: { status: "PENDING" } }),
      countPendingReviews(),
    ]);

  return {
    queueTotal: pendingPlaces + pendingRevisions + eventsPending + offersPending + offerRevisions + reviews,
    places: pendingPlaces,
    events: eventsPending,
    offers: offersPending,
  };
});
