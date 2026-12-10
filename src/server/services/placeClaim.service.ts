/**
 * Place Claim Service
 * 
 * Handles place ownership claim requests and approvals.
 * Business-based ownership model.
 */

import prisma from "@/lib/prisma";
import { PlaceClaimRequestStatus } from "@prisma/client";
import { logAdminAudit } from "./adminAuditLog.service";

/**
 * Get all pending claim requests
 * Admin only
 */
export async function getPendingClaimRequests() {
  return prisma.placeClaimRequest.findMany({
    where: {
      status: PlaceClaimRequestStatus.PENDING,
    },
    include: {
      place: {
        select: {
          id: true,
          title: true,
          formattedAddr: true,
          status: true,
          ownerBusinessId: true,
        },
      },
      user: {
        select: {
          id: true,
          email: true,
          displayName: true,
        },
      },
      business: {
        select: {
          id: true,
          name: true,
          ownerUserId: true,
        },
      },
    },
    orderBy: {
      createdAt: "asc",
    },
  });
}

/**
 * Get claim request by ID
 */
export async function getClaimRequest(claimId: string) {
  return prisma.placeClaimRequest.findUnique({
    where: { id: claimId },
    include: {
      place: {
        select: {
          id: true,
          title: true,
          formattedAddr: true,
          status: true,
          ownerBusinessId: true,
        },
      },
      user: {
        select: {
          id: true,
          email: true,
          displayName: true,
        },
      },
      business: {
        select: {
          id: true,
          name: true,
          ownerUserId: true,
        },
      },
    },
  });
}

/** Approve one pending claim for a place without a business owner. */
export async function approvePlaceClaim(
  claimId: string,
  reviewer: { id: string; role: "ADMIN" | "MODERATOR" },
  note?: string,
) {
  await prisma.$transaction(async tx => {
    const claim = await tx.placeClaimRequest.findUnique({
      where: { id: claimId },
      select: { placeId: true, businessId: true, status: true },
    });

    if (!claim || claim.status !== PlaceClaimRequestStatus.PENDING) {
      throw new Error("Claim request is no longer pending");
    }

    const place = await tx.place.updateMany({
      where: { id: claim.placeId, ownerBusinessId: null },
      data: { ownerBusinessId: claim.businessId },
    });
    if (!place.count) throw new Error("Place already has a business owner");

    const reviewed = await tx.placeClaimRequest.updateMany({
      where: { id: claimId, status: PlaceClaimRequestStatus.PENDING },
      data: {
        status: PlaceClaimRequestStatus.APPROVED,
        reviewedAt: new Date(),
        reviewedByUserId: reviewer.id,
        note: note || null,
      },
    });
    if (!reviewed.count) throw new Error("Claim request is no longer pending");

    await logAdminAudit({
      actorId: reviewer.id,
      actorRole: reviewer.role,
      action: "PLACE_CLAIM_APPROVED",
      entityType: "PLACE",
      entityId: claim.placeId,
      before: { ownerBusinessId: null },
      after: { ownerBusinessId: claim.businessId },
      metadata: { claimId },
    }, tx);
  });
}

/**
 * Reject a place claim request
 * Does not change place ownership
 * 
 * @param claimId - Claim request ID
 * @param reviewedByUserId - Admin user ID
 * @param note - Required rejection reason
 */
export async function rejectPlaceClaim(
  claimId: string,
  reviewedByUserId: string,
  note: string
) {
  if (!note?.trim()) {
    throw new Error("Rejection note is required");
  }

  const reviewed = await prisma.placeClaimRequest.updateMany({
    where: { id: claimId, status: PlaceClaimRequestStatus.PENDING },
    data: {
      status: PlaceClaimRequestStatus.REJECTED,
      reviewedAt: new Date(),
      reviewedByUserId,
      note,
    },
  });
  if (!reviewed.count) throw new Error("Claim request is no longer pending");

  console.log(`[CLAIM] Rejected claim ${claimId} - Reason: ${note}`);
}

/**
 * Manually assign a business as owner of a place
 * Admin only - direct assignment without claim request
 * 
 * @param placeId - Place ID
 * @param businessId - Business ID to assign as owner
 * @param assignedByUserId - Admin user ID
 */
export async function manuallyAssignPlaceOwner(
  placeId: string,
  businessId: string,
  assignedByUserId: string
) {
  // Verify place exists
  const place = await prisma.place.findUnique({
    where: { id: placeId },
    select: { id: true, title: true, ownerBusinessId: true },
  });

  if (!place) {
    throw new Error("Place not found");
  }

  // Verify business exists
  const business = await prisma.business.findUnique({
    where: { id: businessId },
    select: { id: true, name: true },
  });

  if (!business) {
    throw new Error("Business not found");
  }

  // Update place ownership
  await prisma.place.update({
    where: { id: placeId },
    data: {
      ownerBusinessId: businessId,
    },
  });

  console.log(`[CLAIM] Manual assignment - Place ${placeId} (${place.title}) assigned to Business ${businessId} (${business.name}) by admin ${assignedByUserId}`);
}
