import { utcEventTimestampSql } from "@/server/services/analytics/canonicalAudience";
import "server-only";
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { getPublicListingActivityWhere } from "@/server/public/publicContentVisibility";
import { isDeferredPublicFeatureEnabled } from "@/lib/config/publicReleaseScope";
import { getBoostablePublishedOfferWhere } from "./boostEligibility";

type Due = {
  chargeId: string; boostId: string; endAt: Date; checkedAt: Date; activatedAt: Date | null;
  activityId: string | null; offerId: string | null; valid: boolean;
};

// A five-minute system check, independent of user traffic. A missing interval
// leaves the period unconfirmed. Never infer historical delivery from expiry.
export async function checkBoostFulfillment(now = new Date()) {
  const total = { checked: 0, confirmed: 0, blocked: 0 };
  for (let page = 0; page < 4; page++) {
    const result = await checkBatch(now);
    total.checked += result.checked;
    total.confirmed += result.confirmed;
    total.blocked += result.blocked;
    if (result.checked < 100) break;
  }
  return total;
}

async function checkBatch(now: Date) {
  return prisma.$transaction(async tx => {
    const rows = await tx.$queryRaw<Due[]>`
      SELECT f."chargeId", f."boostId", f."endAt", f."checkedAt", f."activatedAt",
        b."activityId", b."offerId",
        COALESCE(b."startAt" = f."startAt" AND b."endAt" = f."endAt"
          AND NOT b."isFreeDaily" AND b.currency = 'BYN' AND b.price = -t.amount
          AND t.status = 'SUCCEEDED' AND t.type = 'FEATURE_CHARGE' AND t.amount < 0
          AND t.currency = 'BYN' AND t."affectsAdvertisingDeposit" AND t."referenceId" = b.id
          AND ((t."referenceType" = 'EVENT' AND b."activityId" IS NOT NULL AND b."offerId" IS NULL)
            OR (t."referenceType" = 'OFFER' AND b."offerId" IS NOT NULL AND b."activityId" IS NULL))
          AND (b."businessId" IS NULL OR b."businessId" = a."businessId"), false) AS valid
      FROM "BoostFulfillment" f
      JOIN "BillingTransaction" t ON t.id = f."chargeId"
      JOIN "BillingAccount" a ON a.id = t."billingAccountId"
      LEFT JOIN "Boost" b ON b.id = f."boostId" AND b."billingTransactionId" = t.id
      WHERE f."confirmedAt" IS NULL AND f."blockedAt" IS NULL
        AND f."checkedAt" <= ${utcEventTimestampSql(new Date(now.getTime() - 240_000))}
      ORDER BY f."checkedAt", f."chargeId"
      LIMIT 100 FOR UPDATE OF f, t SKIP LOCKED
    `;
    if (!rows.length) return { checked: 0, confirmed: 0, blocked: 0 };
    const events = rows.filter(r => r.activityId);
    const offers = rows.filter(r => r.offerId);
    // Test calendar expiry at the end of each paid window, even if the job is late.
    // Key by Boost: two periods for the same event can have different cutoffs.
    const windows = new Map<number, string[]>();
    for (const r of events) {
      const cutoff = Math.min(now.getTime(), r.endAt.getTime());
      const ids = windows.get(cutoff) ?? [];
      ids.push(r.boostId);
      windows.set(cutoff, ids);
    }
    const availableBoosts = new Set(events.length ? (await tx.boost.findMany({
      where: { OR: Array.from(windows, ([cutoff, ids]) => ({
        id: { in: ids },
        activity: { type: "EVENT" as const, AND: [getPublicListingActivityWhere(new Date(cutoff))] },
      })) },
      select: { id: true },
    })).map(x => x.id) : []);
    const offerWindows = new Map<number, string[]>();
    const runningOfferBoostIds: string[] = [];
    for (const r of offers) {
      if (now < r.endAt) {
        runningOfferBoostIds.push(r.boostId);
        continue;
      }
      const cutoff = r.endAt.getTime();
      const ids = offerWindows.get(cutoff) ?? [];
      ids.push(r.boostId);
      offerWindows.set(cutoff, ids);
    }
    const offerChecks: Prisma.BoostWhereInput[] = Array.from(offerWindows, ([cutoff, ids]) => {
      const end = new Date(cutoff);
      return {
        id: { in: ids },
        offer: { AND: [
          getBoostablePublishedOfferWhere(end),
          // Publication/owner predicates read current state, not historical
          // snapshots. Do not infer completion if relevant rows were changed
          // after the paid window. Send ambiguous cases to manual review.
          { updatedAt: { lte: end }, place: {
            updatedAt: { lte: end },
            OR: [{ ownerBusiness: { is: null } }, { ownerBusiness: { updatedAt: { lte: end } } }],
          } },
        ] },
      };
    });
    if (runningOfferBoostIds.length) offerChecks.push({
      id: { in: runningOfferBoostIds },
      offer: getBoostablePublishedOfferWhere(now),
    });
    const availableOfferBoosts = new Set(offerChecks.length && isDeferredPublicFeatureEnabled("classes") ? (await tx.boost.findMany({
      where: { OR: offerChecks },
      select: { id: true },
    })).map(x => x.id) : []);
    const blocked: string[] = [], confirmed: string[] = [], active: string[] = [];
    for (const r of rows) {
      const available = r.activityId ? availableBoosts.has(r.boostId) : r.offerId && availableOfferBoosts.has(r.boostId);
      if (!r.valid || !available || Math.min(now.getTime(), r.endAt.getTime()) - r.checkedAt.getTime() > 600_000 ||
          (now >= r.endAt && !r.activatedAt)) blocked.push(r.chargeId);
      else if (now >= r.endAt) confirmed.push(r.chargeId);
      else active.push(r.chargeId);
    }
    for (const ids of [blocked, confirmed, active]) {
      if (!ids.length) continue;
      const change = ids === blocked ? Prisma.sql`"blockedAt" = ${utcEventTimestampSql(now)}` :
        ids === confirmed ? Prisma.sql`"confirmedAt" = ${utcEventTimestampSql(now)}` :
          Prisma.sql`"activatedAt" = COALESCE("activatedAt", ${utcEventTimestampSql(now)})`;
      await tx.$executeRaw`UPDATE "BoostFulfillment" SET "checkedAt" = ${utcEventTimestampSql(now)}, ${change}
        WHERE "chargeId" IN (${Prisma.join(ids)}) AND "blockedAt" IS NULL AND "confirmedAt" IS NULL`;
    }
    return { checked: rows.length, confirmed: confirmed.length, blocked: blocked.length };
  });
}
