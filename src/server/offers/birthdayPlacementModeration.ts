import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";

/**
 * «Праздники» catalogue placement (AUDIT LX-01).
 *
 * The birthday catalogue, builder and candidate ranking require
 * OfferPlacement{key: BIRTHDAY, status: APPROVED}. The offer wizard only ever
 * creates REQUESTED rows, so nothing reached the catalogue. Policy (owner):
 * a successful moderation of a party Offer approves its requested BIRTHDAY
 * placement; an admin can withdraw it manually (REJECTED, with reason), and a
 * withdrawn placement is never re-approved implicitly.
 *
 * Every transition is checked here on the server and written to
 * AdminAuditLog in the same transaction.
 */
const PARTY_PRODUCT_TYPES = ["PARTY_PACKAGE", "PARTY_SERVICE"] as const;

type Tx = Prisma.TransactionClient;

export class BirthdayPlacementError extends Error {
  constructor(
    public readonly code: "OFFER_NOT_FOUND" | "NOT_A_PARTY_OFFER" | "NOT_PUBLISHED" | "PLACEMENT_NOT_REQUESTED" | "REASON_REQUIRED",
    message: string,
    public readonly status = 409,
  ) {
    super(message);
    this.name = "BirthdayPlacementError";
  }
}

export type PlacementActor = { id: string | null; role: string };

/**
 * Approves a REQUESTED BIRTHDAY placement of a PUBLISHED, non-archived party
 * Offer. Returns false (no-op) for anything else, including REJECTED rows
 * that an admin withdrew. Call only from moderator-controlled publication.
 */
export async function approveRequestedBirthdayPlacementInTx(
  tx: Tx,
  offerId: string,
  actor: PlacementActor,
  source: "offer.approve" | "offer.revision_approve" | "offer.direct_publish",
): Promise<boolean> {
  const offer = await tx.offer.findUnique({
    where: { id: offerId },
    select: { status: true, archivedAt: true, productType: true, place: { select: { status: true, archivedAt: true } } },
  });
  if (!offer || offer.status !== "PUBLISHED" || offer.archivedAt ||
      !offer.productType || !(PARTY_PRODUCT_TYPES as readonly string[]).includes(offer.productType) ||
      offer.place?.status !== "PUBLISHED" || offer.place.archivedAt) {
    return false;
  }
  const now = new Date();
  const updated = await tx.offerPlacement.updateMany({
    where: { offerId, key: "BIRTHDAY", status: "REQUESTED" },
    data: { status: "APPROVED", reviewedAt: now, reviewedById: actor.id },
  });
  if (updated.count === 0) return false;
  await tx.adminAuditLog.create({
    data: {
      actorId: actor.id,
      actorRole: actor.role,
      action: "offer.placement_approved",
      entityType: "Offer",
      entityId: offerId,
      before: { key: "BIRTHDAY", status: "REQUESTED" },
      after: { key: "BIRTHDAY", status: "APPROVED" },
      metadata: { source },
    },
  });
  return true;
}

/** Admin action: approve or withdraw the BIRTHDAY placement explicitly. */
export async function setBirthdayPlacementByAdmin(input: {
  offerId: string;
  actor: PlacementActor;
  action: "APPROVE" | "WITHDRAW";
  reason?: string | null;
}) {
  const reason = input.reason?.trim() || null;
  if (input.action === "WITHDRAW" && !reason) {
    throw new BirthdayPlacementError("REASON_REQUIRED", "Укажите причину снятия с «Праздников»", 400);
  }
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Offer" WHERE "id" = ${input.offerId} FOR UPDATE`;
    const offer = await tx.offer.findUnique({
      where: { id: input.offerId },
      select: {
        status: true, archivedAt: true, productType: true,
        placements: { where: { key: "BIRTHDAY" }, select: { status: true } },
      },
    });
    if (!offer) throw new BirthdayPlacementError("OFFER_NOT_FOUND", "Предложение не найдено", 404);
    if (!offer.productType || !(PARTY_PRODUCT_TYPES as readonly string[]).includes(offer.productType)) {
      throw new BirthdayPlacementError("NOT_A_PARTY_OFFER", "Это не праздничное предложение");
    }
    const current = offer.placements[0]?.status ?? null;
    if (input.action === "APPROVE") {
      if (offer.status !== "PUBLISHED" || offer.archivedAt) {
        throw new BirthdayPlacementError("NOT_PUBLISHED", "Одобрить можно только опубликованное предложение");
      }
      if (!current) {
        throw new BirthdayPlacementError("PLACEMENT_NOT_REQUESTED", "Бизнес не запрашивал размещение в «Праздниках»");
      }
    } else if (!current) {
      throw new BirthdayPlacementError("PLACEMENT_NOT_REQUESTED", "Размещения в «Праздниках» нет");
    }
    const next = input.action === "APPROVE" ? "APPROVED" : "REJECTED";
    if (current === next) return { status: next, changed: false };
    const now = new Date();
    await tx.offerPlacement.update({
      where: { offerId_key: { offerId: input.offerId, key: "BIRTHDAY" } },
      data: {
        status: next, reviewedAt: now, reviewedById: input.actor.id,
        rejectionReason: next === "REJECTED" ? reason : null,
      },
    });
    await tx.adminAuditLog.create({
      data: {
        actorId: input.actor.id,
        actorRole: input.actor.role,
        action: next === "APPROVED" ? "offer.placement_approved" : "offer.placement_withdrawn",
        entityType: "Offer",
        entityId: input.offerId,
        before: { key: "BIRTHDAY", status: current },
        after: { key: "BIRTHDAY", status: next },
        reason,
        metadata: { source: "admin.manual" },
      },
    });
    return { status: next, changed: true };
  });
}
