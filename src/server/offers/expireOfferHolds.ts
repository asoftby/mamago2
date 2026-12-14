import type { PrismaClient } from "@prisma/client";
import { lockPlanItemForBooking, releaseDeclinedBookingPlanItem } from "@/server/family/planBooking.service";

const BATCH = 200;

/**
 * Periodic state cleanup; correctness still uses holdUntil and transactional release.
 * An expired slot request leaves the same trace as an unanswered STANDARD request:
 * the plan item is released and the REQUEST_EXPIRED activity lets the
 * standard-booking-expiry cron notify the parent.
 */
export async function expireOfferHolds(db: PrismaClient, now = new Date()) {
  const due = await db.bookingRequest.findMany({
    where: {
      publicationType: "OFFER",
      status: "NEW",
      holdUntil: { lte: now },
      OR: [{ offerSessionId: { not: null } }, { startsAt: { not: null } }],
    },
    orderBy: { holdUntil: "asc" },
    take: BATCH,
    select: { id: true, planItemId: true },
  });
  let requests = 0;
  for (const request of due) {
    const expired = await db.$transaction(async (tx) => {
      // Same lock order as the other booking paths: plan item first.
      if (request.planItemId) await lockPlanItemForBooking(tx, request.planItemId);
      const changed = await tx.bookingRequest.updateMany({
        where: { id: request.id, status: "NEW", holdUntil: { lte: now } },
        data: { status: "EXPIRED", lastActivityAt: now },
      });
      if (changed.count !== 1) return false;
      await releaseDeclinedBookingPlanItem(tx, request.id);
      await tx.bookingActivity.create({
        data: {
          bookingId: request.id, type: "REQUEST_EXPIRED", actorType: "SYSTEM",
          payload: { reason: "RESPONSE_DEADLINE" },
        },
      });
      return true;
    });
    if (expired) requests++;
  }
  const allocations = await db.bookingAllocation.updateMany({
    where: { status: "HELD", expiresAt: { lte: now } },
    data: { status: "EXPIRED" },
  });
  return { requests, allocations: allocations.count };
}
