/**
 * Place Claim Service
 * 
 * Handles place ownership claim requests and approvals.
 * Business-based ownership model.
 */

import prisma from "@/lib/prisma";
import { PlaceClaimRequestStatus, type Prisma } from "@prisma/client";
import { convertLeadWithin, WorkDomainError } from "@/server/services/work/workService";
import { markOfferAccepted } from "@/server/services/sales/salesService";
import { logAdminAudit } from "./adminAuditLog.service";

/** Events of other businesses at the same address are never offered for a transfer. */
const ownerlessEvents = { type: "EVENT", businessId: null, status: { notIn: ["DELETED", "ARCHIVED"] } } satisfies Prisma.ActivityWhereInput;

/** What an administrator needs to decide on a claim: who asks, does it fit the place, which events may go along. */
export async function listPendingClaims(where: { placeId?: string; businessId?: string } = {}) {
  const rows = await prisma.placeClaimRequest.findMany({
    where: { ...where, status: PlaceClaimRequestStatus.PENDING },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: 50,
    select: {
      id: true, createdAt: true,
      place: {
        select: {
          id: true, title: true, formattedAddr: true, phone: true, phone2: true, phone3: true, ownerBusinessId: true,
          city: { select: { name: true } },
        },
      },
      user: { select: { displayName: true, email: true } },
      business: {
        select: {
          id: true, name: true, legalName: true, unp: true, unpVerificationStatus: true, unpOfficialName: true,
          phone: true, contactPhoneVerifiedAt: true, verificationStatus: true, operationalStatus: true,
        },
      },
    },
  });
  const placeIds = [...new Set(rows.map((row) => row.place.id))];
  const events = placeIds.length ? await prisma.activity.findMany({
    where: { ...ownerlessEvents, OR: [{ placeId: { in: placeIds } }, { venue: { placeId: { in: placeIds } } }] },
    orderBy: [{ nextOccurrenceAt: { sort: "desc", nulls: "last" } }, { id: "asc" }], take: 300,
    select: { id: true, title: true, placeId: true, nextOccurrenceAt: true, venue: { select: { placeId: true } }, organizer: { select: { name: true } } },
  }) : [];
  const digits = (phone: string | null) => phone?.replace(/\D/g, "") || null;
  return rows.map(({ place, business, user, ...claim }) => ({
    id: claim.id, at: claim.createdAt.toISOString(),
    place: { id: place.id, title: place.title, address: [place.city?.name, place.formattedAddr].filter(Boolean).join(", "), owned: place.ownerBusinessId !== null },
    person: user.displayName ?? user.email,
    business: {
      id: business.id, name: business.legalName || business.name, unp: business.unp,
      unpStatus: business.unpVerificationStatus, officialName: business.unpOfficialName,
      phone: business.phone, phoneVerified: business.contactPhoneVerifiedAt !== null,
      approved: business.verificationStatus === "APPROVED" && business.operationalStatus === "ACTIVE",
    },
    samePhone: [place.phone, place.phone2, place.phone3].some((phone) => digits(phone) !== null && digits(phone) === digits(business.phone)),
    events: events.filter((event) => event.placeId === place.id || event.venue?.placeId === place.id)
      .map((event) => ({ id: event.id, title: event.title, at: event.nextOccurrenceAt?.toISOString() ?? null, organizer: event.organizer?.name ?? null })),
  }));
}
export type PendingClaim = Awaited<ReturnType<typeof listPendingClaims>>[number];

/**
 * A company still in its first check has no membership yet, so its cabinet is closed, but it may already ask for a place.
 * The request grants nothing: approval needs a confirmed business. A revoked owner has a membership row and gets null.
 */
export async function findApplicantBusiness(userId: string) {
  return prisma.business.findFirst({
    where: { ownerUserId: userId, verificationStatus: "PENDING", members: { none: { userId } } },
    select: { id: true, name: true, legalName: true },
  });
}

/** «Это моё место»: one pending request per business, only for a place without an owner. */
export async function submitPlaceClaim(placeId: string, businessId: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    const [place] = await tx.$queryRaw<{ title: string; ownerBusinessId: string | null }[]>`
      SELECT "title", "ownerBusinessId" FROM "Place" WHERE "id" = ${placeId} AND "archivedAt" IS NULL FOR NO KEY UPDATE`;
    if (!place) return { ok: false, code: "NOT_FOUND" } as const;
    if (place.ownerBusinessId) return { ok: false, code: place.ownerBusinessId === businessId ? "ALREADY_YOURS" : "ALREADY_OWNED" } as const;
    const existing = await tx.placeClaimRequest.findFirst({ where: { placeId, businessId, status: PlaceClaimRequestStatus.PENDING }, select: { id: true } });
    if (existing) return { ok: true, id: existing.id, title: place.title, created: false } as const;
    const claim = await tx.placeClaimRequest.create({ data: { placeId, userId, businessId, status: PlaceClaimRequestStatus.PENDING }, select: { id: true } });
    return { ok: true, id: claim.id, title: place.title, created: true } as const;
  });
}

/**
 * Hands an ownerless place over to the business. Its offers follow the place by themselves, events only if chosen.
 * The sales history of the place moves to the business in the same step.
 */
export async function approvePlaceClaim(
  claimId: string,
  reviewer: { id: string; role: "ADMIN" | "MODERATOR" },
  { note, eventIds = [] }: { note?: string | null; eventIds?: string[] } = {},
) {
  const closed = () => new WorkDomainError("CONFLICT", "Заявка уже рассмотрена");
  return prisma.$transaction(async tx => {
    const claim = await tx.placeClaimRequest.findUnique({
      where: { id: claimId },
      select: { placeId: true, businessId: true, userId: true, status: true, place: { select: { title: true } } },
    });
    if (!claim || claim.status !== PlaceClaimRequestStatus.PENDING) throw closed();

    const place = await tx.place.updateMany({
      where: { id: claim.placeId, ownerBusinessId: null },
      data: { ownerBusinessId: claim.businessId },
    });
    if (!place.count) throw new WorkDomainError("CONFLICT", "У места уже есть владелец");

    // Same condition as for an owner assigned by hand.
    const eligible = await tx.business.count({ where: { id: claim.businessId, operationalStatus: "ACTIVE", verificationStatus: "APPROVED" } });
    if (!eligible) throw new WorkDomainError("CONFLICT", "Сначала подтвердите бизнес в «Заявках бизнеса»");

    const reviewed = await tx.placeClaimRequest.updateMany({
      where: { id: claimId, status: PlaceClaimRequestStatus.PENDING },
      data: { status: PlaceClaimRequestStatus.APPROVED, reviewedAt: new Date(), reviewedByUserId: reviewer.id, note: note || null },
    });
    if (!reviewed.count) throw closed();

    const chosen = [...new Set(eventIds)];
    if (chosen.length) {
      const moved = await tx.activity.updateMany({
        where: { ...ownerlessEvents, id: { in: chosen }, OR: [{ placeId: claim.placeId }, { venue: { placeId: claim.placeId } }] },
        data: { businessId: claim.businessId },
      });
      if (moved.count !== chosen.length) throw new WorkDomainError("CONFLICT", "Список событий изменился. Обновите страницу.");
    }

    await tx.articleMention.updateMany({
      where: { placeId: claim.placeId, decision: "PLACE" }, data: { decision: "CLIENT", businessId: claim.businessId },
    });
    const lead = await tx.crmLead.findUnique({ where: { placeId: claim.placeId }, select: { id: true, businessId: true } });
    if (lead && !lead.businessId) {
      await markOfferAccepted(tx, reviewer.id, lead.id);
      await convertLeadWithin(tx, reviewer, lead.id, claim.businessId);
    }

    await logAdminAudit({
      actorId: reviewer.id,
      actorRole: reviewer.role,
      action: "PLACE_CLAIM_APPROVED",
      entityType: "PLACE",
      entityId: claim.placeId,
      before: { ownerBusinessId: null },
      after: { ownerBusinessId: claim.businessId },
      metadata: { claimId, ...(chosen.length ? { eventIds: chosen } : {}) },
    }, tx);
    return { userId: claim.userId, placeId: claim.placeId, title: claim.place.title };
  });
}

/** Does not change the ownership; the reason is shown to the applicant. */
export async function rejectPlaceClaim(claimId: string, reviewedByUserId: string, note: string) {
  if (!note?.trim()) throw new WorkDomainError("CONFLICT", "Укажите причину отказа");
  const reviewed = await prisma.placeClaimRequest.updateManyAndReturn({
    where: { id: claimId, status: PlaceClaimRequestStatus.PENDING },
    data: { status: PlaceClaimRequestStatus.REJECTED, reviewedAt: new Date(), reviewedByUserId, note: note.trim() },
    select: { userId: true, placeId: true, place: { select: { title: true } } },
  });
  const claim = reviewed[0];
  if (!claim) throw new WorkDomainError("CONFLICT", "Заявка уже рассмотрена");
  return { userId: claim.userId, placeId: claim.placeId, title: claim.place.title };
}

/** Assign an unowned place, preserving any existing business ownership. */
export async function manuallyAssignPlaceOwner(placeId: string, businessId: string, assignedByUserId: string) {
  return prisma.$transaction(async (tx) => {
    const actor = await tx.user.findFirst({
      where: { id: assignedByUserId, role: "ADMIN", status: "ACTIVE", deletedAt: null },
      select: { id: true },
    });
    if (!actor) return { ok: false, code: "FORBIDDEN" } as const;

    const businesses = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Business"
      WHERE id = ${businessId} AND "operationalStatus" = 'ACTIVE' AND "verificationStatus" = 'APPROVED'
      FOR SHARE
    `;
    if (!businesses.length) return { ok: false, code: "BUSINESS_NOT_ELIGIBLE" } as const;

    const assigned = await tx.place.updateMany({
      where: { id: placeId, ownerBusinessId: null },
      data: { ownerBusinessId: businessId },
    });
    if (!assigned.count) {
      const current = await tx.place.findUnique({ where: { id: placeId }, select: { ownerBusinessId: true } });
      if (!current) return { ok: false, code: "PLACE_NOT_FOUND" } as const;
      if (current.ownerBusinessId === businessId) return { ok: true, changed: false } as const;
      return { ok: false, code: "PLACE_ALREADY_OWNED" } as const;
    }

    await logAdminAudit({
      actorId: actor.id,
      actorRole: "ADMIN",
      action: "PLACE_OWNER_ASSIGNED",
      entityType: "PLACE",
      entityId: placeId,
      before: { ownerBusinessId: null },
      after: { ownerBusinessId: businessId },
    }, tx);
    return { ok: true, changed: true } as const;
  });
}
