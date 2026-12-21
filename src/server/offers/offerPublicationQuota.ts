import type { Prisma } from "@prisma/client";

export class OfferPublicationQuotaError extends Error {
  readonly code = "FREE_OFFER_LIMIT_REACHED";
  constructor() {
    super("Лимит предложений исчерпан. Для дополнительного предложения требуется платное размещение.");
  }
}

/** Caller must perform the publication/restore in the same transaction. */
export async function assertOfferPublicationQuota(
  tx: Prisma.TransactionClient, placeId: string | null, offerId?: string, now = new Date(),
) {
  if (!placeId) return;
  const place = await tx.place.findUnique({ where: { id: placeId }, select: { ownerBusinessId: true } });
  const businessId = place?.ownerBusinessId;
  if (!businessId) return;
  // Serialize per business, across all of its venues. No key change required.
  await tx.$queryRaw`SELECT id FROM "Business" WHERE id = ${businessId} FOR NO KEY UPDATE`;
  const [subscriptions, placements, services] = await Promise.all([
    tx.subscription.findMany({ where: { billingAccount: { businessId }, status: { in: ["ACTIVE", "TRIALING"] }, currentPeriodStart: { lte: now }, currentPeriodEnd: { gt: now } }, select: { plan: { select: { maxOffers: true } } } }),
    tx.businessPlacement.findMany({ where: { businessId, status: { in: ["ACTIVE", "EXPIRING"] }, startsAt: { lte: now }, endsAt: { gt: now } }, select: { plan: { select: { maxOffers: true } } } }),
    tx.businessServicePlacement.findMany({ where: { businessId, entityType: "OFFER", entityId: { not: null }, status: { in: ["ACTIVE", "EXPIRING"] }, startsAt: { lte: now }, endsAt: { gt: now } }, select: { entityId: true } }),
  ]);
  const paidIds = services.flatMap(row => row.entityId ? [row.entityId] : []);
  if (offerId && paidIds.includes(offerId)) return;
  const limit = Math.max(1, ...subscriptions.map(row => row.plan.maxOffers), ...placements.map(row => row.plan?.maxOffers ?? 0));
  const published = await tx.offer.count({ where: { status: "PUBLISHED", archivedAt: null, id: { notIn: [...paidIds, ...(offerId ? [offerId] : [])] }, place: { ownerBusinessId: businessId } } });
  if (published >= limit) throw new OfferPublicationQuotaError();
}
