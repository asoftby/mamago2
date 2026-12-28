import "server-only";

import { BookingKind } from "@prisma/client";
import prisma from "@/lib/prisma";
import { resolveBookingServiceEnd } from "@/lib/booking/effectiveServiceEnd";
import { REPUTATION_PERIOD_DAYS, reputationScore, type Reputation } from "@/lib/business/reputation";

/** Reputation of several businesses at once: two queries whatever their number. */
export async function getReputationMap(businessIds: string[], now = new Date()): Promise<Map<string, Reputation>> {
  if (businessIds.length === 0) return new Map();
  const since = new Date(now.getTime() - REPUTATION_PERIOD_DAYS * 86_400_000);
  const [requests, cards] = await Promise.all([
    prisma.bookingRequest.findMany({
      // Requests the business typed in itself would only flatter it.
      where: { businessId: { in: businessIds }, createdAt: { gte: since }, kind: BookingKind.STANDARD, manualRequestKey: null },
      select: {
        businessId: true, status: true, createdAt: true, firstResponseAt: true, rejectedAt: true,
        requestedDate: true, startsAt: true, endsAt: true, campShiftDateTo: true,
        session: { select: { startsAt: true } },
        offerSession: { select: { startAt: true, endAt: true } },
      },
    }),
    // Completeness is already projected for the assistant: published places and events.
    prisma.businessContentAssistantCandidate.groupBy({
      by: ["businessId", "hasIssues"],
      where: { businessId: { in: businessIds }, eligibleThrough: { gte: now } },
      _count: { _all: true },
    }),
  ]);

  return new Map(businessIds.map((id) => {
    const own = cards.filter((row) => row.businessId === id);
    const total = own.reduce((sum, row) => sum + row._count._all, 0);
    const complete = own.reduce((sum, row) => sum + (row.hasIssues ? 0 : row._count._all), 0);
    const rows = requests.filter((row) => row.businessId === id)
      .map((row) => ({ ...row, serviceEndsAt: resolveBookingServiceEnd(row) }));
    return [id, reputationScore({ complete, total }, rows, now)];
  }));
}

export async function getBusinessReputation(businessId: string) {
  return (await getReputationMap([businessId])).get(businessId)!;
}
