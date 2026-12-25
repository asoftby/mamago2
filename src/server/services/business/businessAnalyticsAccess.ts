import type { AnalyticsEntityType, Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";

/** Explicit tenant assignment wins over legacy creator ownership. These are
 * read-only analytics predicates; they do not grant edit or publish rights. */
export function analyticsActivityOwnerWhere(userId: string, businessId: string): Prisma.ActivityWhereInput {
  return { OR: [{ businessId }, { businessId: null, ownerUserId: userId }] };
}

export function analyticsPlaceOwnerWhere(userId: string, businessId: string): Prisma.PlaceWhereInput {
  return { OR: [{ ownerBusinessId: businessId }, { ownerBusinessId: null, createdByUserId: userId }] };
}

/**
 * P0 server-side ownership check for the Business Analytics drill-down
 * (Task 3 Business Analytics MVP). Never trust entityId sent by the client —
 * every business analytics detail request must re-verify that the requested
 * publication actually belongs to the caller's own business before any
 * UserEvent aggregation runs.
 *
 * Mirrors the exact ownership rules already used for Business's own content
 * (see `getBusinessWorkspaceData`/`canManageActivityById`/
 * `src/app/api/business/offers/[id]/route.ts`): Event via Activity.businessId
 * / ownerUserId; Offer via the real Offer model's place.ownerBusinessId /
 * place.createdByUserId; Place via its own ownerBusinessId /
 * createdByUserId. Explicit assignment wins over creator fallback. Archived
 * rows remain readable for historical analytics. Article/Route are rejected.
 */
export async function businessOwnsPublication(params: {
  userId: string;
  businessId: string;
  entityType: AnalyticsEntityType;
  entityId: string;
}): Promise<boolean> {
  const { userId, businessId, entityType, entityId } = params;

  if (entityType === "EVENT") {
    const row = await prisma.activity.findFirst({
      where: {
        id: entityId,
        type: "EVENT",
        ...analyticsActivityOwnerWhere(userId, businessId),
      },
      select: { id: true },
    });
    if (row) return true;
    return Boolean(await prisma.deletedEventPublication.findFirst({
      where: { id: entityId, businessId }, select: { id: true },
    }));
  }

  if (entityType === "OFFER") {
    const row = await prisma.offer.findFirst({
      where: {
        id: entityId,
        OR: [{ place: analyticsPlaceOwnerWhere(userId, businessId) }, { placeId: null, ownerBusinessId: businessId }],
      },
      select: { id: true },
    });
    return !!row;
  }

  if (entityType === "PLACE") {
    const row = await prisma.place.findFirst({
      where: {
        id: entityId,
        ...analyticsPlaceOwnerWhere(userId, businessId),
      },
      select: { id: true },
    });
    return !!row;
  }

  // ARTICLE / ROUTE: not a business-owned publication type in this MVP — fail closed.
  return false;
}
