import { cache } from "react";
import prisma from "@/lib/prisma";
import { MODERATION_PENDING_EVENT_WHERE } from "./queuePredicates";
import type { ModerationNavCounts } from "@/lib/admin/moderationSidebarConfig";

/**
 * Агрегирует счётчики для бейджа «Очередь» и детальную разбивку.
 * queueTotal = места (новые) + правки мест + события + предложения в статусе PENDING.
 */
export const getModerationNavCounts = cache(async function getModerationNavCounts(): Promise<ModerationNavCounts> {
  const [pendingPlaces, pendingRevisions, eventsPending, offersPending] =
    await Promise.all([
      prisma.place.count({ where: { status: "PENDING" } }),
      prisma.placeRevision.count({ where: { status: "PENDING" } }),
      prisma.activity.count({ where: MODERATION_PENDING_EVENT_WHERE }),
      prisma.offer.count({ where: { status: "PENDING" } }),
    ]);

  return {
    queueTotal: pendingPlaces + pendingRevisions + eventsPending + offersPending,
    places: pendingPlaces,
    events: eventsPending,
    offers: offersPending,
  };
});
