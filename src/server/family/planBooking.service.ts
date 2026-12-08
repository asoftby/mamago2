import prisma from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { mapParentBookingRow, PARENT_BOOKING_SELECT } from "@/server/services/booking/parentBookings.service";
import { planScopeFor, activePlanScopeFor, familyIdForWrite } from "./familyAccess";
import { familyReadsEnabled } from "./familyScope";
import {
  bookingStatusLabel,
  pickAutoLinkCandidate,
  pickBookingToShow,
  toDateOnly,
  type PlanBookingState,
  type PlanBookingStatus,
} from "./planBookingPure";

export type ResolvePlanLinkInput = {
  userId: string | null | undefined;
  planItemId?: string | null;
  publicationType: "EVENT" | "OFFER" | "PLACE" | string;
  publicationId: string;
  requestedDate: Date | null;
};

/**
 * Plan item a new booking belongs to. An explicit id must be visible to the user
 * (own or shared family item) — otherwise `{ invalid: true }`. Without an id the
 * booking is auto-linked only when exactly one not-yet-booked item matches.
 */
export async function resolveBookingPlanItem(
  input: ResolvePlanLinkInput,
): Promise<{ planItemId: string | null; invalid: boolean }> {
  if (!input.userId) return { planItemId: null, invalid: !!input.planItemId };

  if (input.planItemId) {
    const item = await prisma.planItem.findFirst({
      where: { id: input.planItemId, ...(await activePlanScopeFor(input.userId)) },
      select: { id: true },
    });
    return item ? { planItemId: item.id, invalid: false } : { planItemId: null, invalid: true };
  }

  if (!familyReadsEnabled()) return { planItemId: null, invalid: false };
  const target =
    input.publicationType === "EVENT"
      ? { activityId: input.publicationId }
      : input.publicationType === "PLACE"
        ? { placeId: input.publicationId }
        : null;
  if (!target) return { planItemId: null, invalid: false };

  const rows = await prisma.planItem.findMany({
    where: { ...(await activePlanScopeFor(input.userId)), ...target },
    select: {
      id: true,
      date: true,
      bookingRequests: { where: { status: { in: ["NEW", "CONFIRMED", "COMPLETED"] } }, select: { id: true }, take: 1 },
    },
    take: 20,
  });
  const id = pickAutoLinkCandidate(
    rows.map((r) => ({ id: r.id, date: r.date, hasActiveBooking: r.bookingRequests.length > 0 })),
    toDateOnly(input.requestedDate),
  );
  return { planItemId: id, invalid: false };
}

/** Shared row lock for booking creation and all status transitions touching a plan item.
 * Order: publication/resource locks (if needed), PlanItem, then BookingRequest.
 * FOR UPDATE also conflicts with the FK key-share lock of new linked bookings.
 * A missing row means a prior cleanup already removed the item.
 */
export async function lockPlanItemForBooking(tx: Prisma.TransactionClient, planItemId: string): Promise<boolean> {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "PlanItem" WHERE "id" = ${planItemId} FOR UPDATE`;
  return rows.length > 0;
}

/**
 * Resolve the plan occurrence for a booked Event while the caller holds the
 * Activity FOR UPDATE lock and is creating BookingRequest in the same DB
 * transaction. A failed booking cannot leave a phantom PlanItem behind.
 *
 * Prefer an existing occurrence at exactly this time; otherwise reuse an
 * unbooked item already saved for this day. A second independently booked
 * time on the same day gets a separate occurrence rather than moving the
 * first booking in the user's plan.
 */
export async function ensureEventBookingPlanItem(
  tx: Prisma.TransactionClient,
  input: {
    userId: string | null | undefined;
    activityId: string;
    date: Date | null;
    startsAt: Date | null;
    title: string;
    coverImageUrl: string | null;
    linkedPlanItemId: string | null;
  },
): Promise<string | null> {
  if (!input.userId || (!input.linkedPlanItemId && !input.date)) return null;
  const scope = await activePlanScopeFor(input.userId);
  if (input.linkedPlanItemId) {
    if (!await lockPlanItemForBooking(tx, input.linkedPlanItemId)) return null;
    // The pre-transaction access check may be stale after waiting for cleanup.
    const linked = await tx.planItem.findFirst({
      where: { ...scope, id: input.linkedPlanItemId, activityId: input.activityId },
      select: {
        id: true, date: true, startsAt: true,
        bookingRequests: { where: { status: { in: ["NEW", "CONFIRMED", "COMPLETED"] } }, select: { id: true }, take: 1 },
      },
    });
    if (!linked || (input.date && linked.date !== input.date.toISOString().slice(0, 10))) return null;
    if (input.startsAt && linked.startsAt &&
        Math.floor(linked.startsAt.getTime() / 60_000) !== Math.floor(input.startsAt.getTime() / 60_000)) return null;
    if (input.startsAt && linked.startsAt?.getTime() !== input.startsAt.getTime()) {
      if (linked.bookingRequests.length > 0) return null;
      await tx.planItem.update({ where: { id: linked.id }, data: { startsAt: input.startsAt, endsAt: null } });
    }
    return linked.id;
  }
  if (!input.date) return null;

  const date = input.date.toISOString().slice(0, 10);
  const where = { ...scope, activityId: input.activityId, date };
  const select = {
    id: true,
    startsAt: true,
    bookingRequests: {
      where: { status: { in: ["NEW", "CONFIRMED", "COMPLETED"] } },
      select: { id: true },
      take: 1,
    },
  } satisfies Prisma.PlanItemSelect;
  const candidates = await tx.planItem.findMany({
    where, select,
    orderBy: { createdAt: "desc" },
    take: 25,
  });
  const sameTime = candidates.find((item) =>
    (item.startsAt?.getTime() ?? null) === (input.startsAt?.getTime() ?? null),
  );
  const unbooked = candidates.find((item) => item.bookingRequests.length === 0);
  const candidate = sameTime ?? unbooked;
  // Re-read under the shared lock. If the last request was declined while
  // we were selecting candidates, the old item may have been deleted.
  const existing = candidate && await lockPlanItemForBooking(tx, candidate.id)
    ? await tx.planItem.findFirst({ where: { ...where, id: candidate.id }, select })
    : null;
  if (existing && (existing.bookingRequests.length === 0 ||
      (existing.startsAt?.getTime() ?? null) === (input.startsAt?.getTime() ?? null))) {
    if (existing.bookingRequests.length === 0 && input.startsAt) {
      await tx.planItem.update({
        where: { id: existing.id },
        // Moving a saved occurrence invalidates its previous end time.
        // Clear it so the canonical event-duration fallback is used.
        data: {
          startsAt: input.startsAt,
          ...(existing.startsAt?.getTime() !== input.startsAt.getTime() ? { endsAt: null } : {}),
        },
      });
    }
    return existing.id;
  }

  const created = await tx.planItem.create({
    data: {
      userId: input.userId,
      familyId: await familyIdForWrite(input.userId),
      activityId: input.activityId,
      date,
      startsAt: input.startsAt,
      title: input.title,
      coverImageUrl: input.coverImageUrl,
      addedByBooking: true,
    },
    select: { id: true },
  });
  return created.id;
}

/** Statuses that end a request without a visit: the plan must not keep it. */
const DECLINED_STATUSES = ["REJECTED", "CANCELLED", "EXPIRED"] as const;
const ACTIVE_BOOKING_STATUSES = ["NEW", "CONFIRMED", "COMPLETED"] as const;

/**
 * Call inside the transaction that moved a request to REJECTED, CANCELLED or
 * EXPIRED, after acquiring the PlanItem row lock BEFORE the status write.
 * Another active request on the same item keeps it untouched.
 * Otherwise an item the request itself created leaves the plan; an item the
 * user had saved before stays saved, only the request link (and so its status
 * label) is dropped. Returns what happened, for tests and logs.
 */
export async function releaseDeclinedBookingPlanItem(
  tx: Prisma.TransactionClient,
  bookingId: string,
): Promise<"none" | "kept" | "removed" | "unlinked"> {
  // Serialize with other declines on the same plan item: two requests declined
  // at once must not both see the other as still active and leave an empty
  // item behind. Each caller has already written its own status, so after the
  // lock a fresh read (READ COMMITTED) sees the other request's final status.
  const link = await tx.bookingRequest.findUnique({ where: { id: bookingId }, select: { planItemId: true } });
  if (!link?.planItemId) return "none";
  await tx.$queryRaw`SELECT "id" FROM "PlanItem" WHERE "id" = ${link.planItemId} FOR UPDATE`;
  const booking = await tx.bookingRequest.findUnique({
    where: { id: bookingId },
    select: {
      status: true,
      activityId: true,
      planItemId: true,
      planItem: {
        select: {
          addedByBooking: true,
          activityId: true,
          bookingRequests: {
            where: { id: { not: bookingId }, status: { in: [...ACTIVE_BOOKING_STATUSES] } },
            select: { id: true },
            take: 1,
          },
        },
      },
    },
  });
  if (!booking?.planItemId || !booking.planItem || !DECLINED_STATUSES.some(status => status === booking.status)) return "none";
  // A legacy replacement may still carry the old booking link and provenance.
  // Never remove an occurrence that now represents a different activity.
  if (booking.planItem.activityId !== booking.activityId) {
    await tx.planItem.update({ where: { id: booking.planItemId }, data: { addedByBooking: false } });
    await tx.bookingRequest.update({ where: { id: bookingId }, data: { planItemId: null } });
    return "unlinked";
  }
  if (booking.planItem.addedByBooking) {
    if (booking.planItem.bookingRequests.length > 0) return "kept";
    // The FK is ON DELETE SET NULL: the request itself stays in «Мои записи».
    await tx.planItem.delete({ where: { id: booking.planItemId } });
    return "removed";
  }
  // A manually saved item stays. Drop every declined link so an older
  // decline cannot become the visible label after the last active request ends.
  await tx.bookingRequest.updateMany({
    where: { planItemId: booking.planItemId, status: { in: [...DECLINED_STATUSES] } },
    data: { planItemId: null },
  });
  return "unlinked";
}

/**
 * Safe booking state per plan item for the viewer. Returns ONLY status, requested
 * date/time and who booked: never customer name/phone/email, comment, child data
 * or business contacts. Items outside the viewer's plan scope yield nothing.
 */
export async function getPlanBookingStates(
  viewerId: string,
  planItemIds: string[],
): Promise<Map<string, PlanBookingState>> {
  const out = new Map<string, PlanBookingState>();
  if (planItemIds.length === 0) return out;
  const rows = await prisma.bookingRequest.findMany({
    where: {
      planItemId: { in: planItemIds },
      planItem: { is: await planScopeFor(viewerId) },
    },
    select: {
      planItemId: true,
      status: true,
      id: true,
      createdAt: true,
      requestedDate: true,
      requestedTime: true,
      userId: true,
      user: { select: { displayName: true } },
    },
  });
  const byItem = new Map<string, typeof rows>();
  for (const r of rows) {
    if (!r.planItemId) continue;
    const list = byItem.get(r.planItemId) ?? [];
    list.push(r);
    byItem.set(r.planItemId, list);
  }
  const shown: Array<{ planItemId: string; id: string }> = [];
  for (const [planItemId, list] of byItem) {
    const row = pickBookingToShow(list.map((r) => ({ ...r, status: r.status as PlanBookingStatus })));
    if (!row) continue;
    const isMine = row.userId === viewerId;
    out.set(planItemId, {
      status: row.status,
      label: bookingStatusLabel(row.status),
      requestedDate: toDateOnly(row.requestedDate),
      requestedTime: row.requestedTime,
      isMine,
      bookedByName: isMine ? null : (row.user?.displayName?.trim() || null),
    });
    if (row.status === "EXPIRED" && isMine) shown.push({ planItemId, id: row.id });
  }
  // Public organizer contacts for the booker's own expired requests: one batched
  // query, only when such a request is shown; other adults never get contacts.
  if (shown.length) {
    const contactRows = await prisma.bookingRequest.findMany({
      where: { id: { in: shown.map((entry) => entry.id) } },
      select: PARENT_BOOKING_SELECT,
    });
    const byId = new Map(contactRows.map((r) => [r.id, mapParentBookingRow(r)]));
    for (const entry of shown) {
      const item = byId.get(entry.id);
      const state = out.get(entry.planItemId);
      if (item && state) {
        state.expiredContacts = { phone: item.organizerPhone, messageUrl: item.organizerMessageUrl };
      }
    }
  }
  return out;
}
