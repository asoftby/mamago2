import type { Prisma } from "@prisma/client";
import { offerOwnerBusinessId } from "@/lib/offers/offerOwner";

/** Published offers a business may have without a paid plan. */
export const FREE_OFFER_LIMIT = 1;

export class OfferPublicationQuotaError extends Error {
  readonly code = "FREE_OFFER_LIMIT_REACHED";
  constructor() {
    super("Лимит предложений исчерпан. Для дополнительного предложения требуется платное размещение.");
  }
}

/** Caller must perform the publication/restore in the same transaction. */
export async function assertOfferPublicationQuota(
  tx: Prisma.TransactionClient, owner: { placeId: string | null; ownerBusinessId?: string | null }, offerId?: string, now = new Date(),
) {
  const place = owner.placeId
    ? await tx.place.findUnique({ where: { id: owner.placeId }, select: { ownerBusinessId: true } }) : null;
  // An online-only class has no Place; its business is stored on the Offer.
  const businessId = offerOwnerBusinessId({ place, ownerBusinessId: owner.ownerBusinessId });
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
  const planLimits = [...subscriptions, ...placements].flatMap(row => row.plan ? [row.plan.maxOffers] : []);
  // Billing contract: 0 in a paid plan means no limit, not "nothing allowed".
  if (planLimits.some(limit => limit <= 0)) return;
  const limit = Math.max(FREE_OFFER_LIMIT, ...planLimits);
  const published = await tx.offer.count({ where: { status: "PUBLISHED", archivedAt: null, id: { notIn: [...paidIds, ...(offerId ? [offerId] : [])] }, OR: [{ place: { ownerBusinessId: businessId } }, { placeId: null, ownerBusinessId: businessId }] } });
  if (published >= limit) throw new OfferPublicationQuotaError();
}
