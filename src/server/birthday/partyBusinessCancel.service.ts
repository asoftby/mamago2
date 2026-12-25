import "server-only";
import {
  BookingKind, BookingStatus, PartyItemRole, PartyItemStatus, PartyOrderStatus,
} from "@prisma/client";
import prisma from "@/lib/prisma";
import { requirePartyBusinessActor } from "./partyBusinessActor";
import { PartyApiError, partyStartAt } from "./partyDraft.validation";
import { lockPartyRequestGroup } from "./partyRequestLock";

/**
 * D-09: the business (OWNER/MANAGER) cancels a CONFIRMED service with a reason.
 * The resource is released and the parent can pick another performer. No money
 * moves here: a prepayment is settled between the business and the parent.
 */
export async function cancelConfirmedPartyRequest(params: {
  businessId: string; actorUserId: string; requestId: string; reason: string;
}) {
  const { businessId, actorUserId, requestId, reason } = params;
  return prisma.$transaction(async (tx) => {
    // Actor and tenant are checked before any lock (AUDIT LX-14).
    const actorRole = await requirePartyBusinessActor(tx, businessId, actorUserId);
    const visible = await tx.bookingRequest.findFirst({
      where: { id: requestId, businessId, kind: BookingKind.PARTY }, select: { id: true },
    });
    if (!visible) throw new PartyApiError(404, "Праздничная заявка не найдена");
    await lockPartyRequestGroup(tx, requestId);
    const req = await tx.bookingRequest.findFirst({
      where: { id: requestId, businessId, kind: BookingKind.PARTY },
      select: {
        status: true, partyStage: true, partyCloseReason: true,
        partyOrderItem: { select: {
          id: true, role: true, confirmedBookingRequestId: true, prepaidAt: true,
          partyOrder: { select: { id: true, eventDate: true, timeFrom: true } },
        } },
      },
    });
    const item = req?.partyOrderItem;
    if (!req || !item) throw new PartyApiError(404, "Праздничная заявка не найдена");
    if (req.status === BookingStatus.CANCELLED && req.partyCloseReason === "BUSINESS_CANCELLED") {
      return { requestId, cancelled: true, alreadyCancelled: true };
    }
    if (req.status !== BookingStatus.CONFIRMED || req.partyStage !== "CONFIRMED" ||
        item.confirmedBookingRequestId !== requestId) {
      throw new PartyApiError(409, "Отменить можно только подтверждённую бронь");
    }
    const order = item.partyOrder;
    const now = new Date();
    if (order.eventDate && order.timeFrom && partyStartAt(order.eventDate, order.timeFrom) <= now) {
      throw new PartyApiError(410, "Праздник уже начался: отмена недоступна");
    }
    await tx.$queryRaw`SELECT "id" FROM "PartyOrder" WHERE "id" = ${order.id} FOR UPDATE`;
    await tx.$queryRaw`SELECT "id" FROM "PartyOrderItem" WHERE "id" = ${item.id} FOR UPDATE`;

    const claimed = await tx.bookingRequest.updateMany({
      where: { id: requestId, businessId, status: BookingStatus.CONFIRMED, partyStage: "CONFIRMED" },
      data: { status: BookingStatus.CANCELLED, partyStage: "CANCELLED",
        partyCloseReason: "BUSINESS_CANCELLED", responseDueAt: null, lastActivityAt: now },
    });
    if (claimed.count !== 1) throw new PartyApiError(409, "Заявка уже изменена");
    await tx.bookingAllocation.updateMany({
      where: { bookingRequestId: requestId, status: { in: ["HELD", "CONFIRMED"] } },
      data: { status: "RELEASED", expiresAt: null },
    });
    await tx.partyQuote.updateMany({
      where: { bookingRequestId: requestId, status: { in: ["ACTIVE", "ACCEPTED"] } },
      data: { status: "WITHDRAWN", decidedAt: now },
    });
    await tx.partyProviderInvite.updateMany({
      where: { bookingRequestId: requestId, status: { in: ["SENT", "QUOTED", "ACCEPTED"] } },
      data: { status: "CANCELLED", resolvedAt: now },
    });
    const released = await tx.partyOrderItem.updateMany({
      where: { id: item.id, confirmedBookingRequestId: requestId },
      data: { status: PartyItemStatus.NEEDS_DECISION, confirmedBookingRequestId: null,
        prepaidAt: null, prepaidMarkedByUserId: null },
    });
    if (released.count !== 1) throw new PartyApiError(409, "Заявка уже изменена");
    if (item.role === PartyItemRole.ANCHOR) {
      // Package parts were confirmed together with the cancelled booking. Left as they
      // are, they would keep the parent from closing the order.
      await tx.partyOrderItem.updateMany({
        where: { partyOrderId: order.id, role: PartyItemRole.INCLUDED, status: PartyItemStatus.CONFIRMED },
        data: { status: PartyItemStatus.CANCELLED },
      });
    }
    await tx.partyOrder.updateMany({
      where: { id: order.id, status: { in: [
        PartyOrderStatus.ANCHOR_CONFIRMED, PartyOrderStatus.AGREED, PartyOrderStatus.CHANGE_PENDING,
      ] } },
      data: {
        version: { increment: 1 },
        // An agreed plan is no longer valid once a performer leaves: the parent picks a
        // replacement and confirms the plan again.
        status: item.role === PartyItemRole.ANCHOR ? PartyOrderStatus.NEEDS_ALTERNATIVE : PartyOrderStatus.ANCHOR_CONFIRMED,
      },
    });
    await tx.bookingActivity.create({
      data: {
        bookingId: requestId, type: "STATUS_CHANGED", actorType: "BUSINESS", actorId: actorUserId,
        payload: { toStage: "CANCELLED", reason, actorRole, wasPrepaid: item.prepaidAt !== null },
      },
    });
    await tx.partyOutbox.create({
      data: {
        eventType: "PARTY_BUSINESS_CANCELLED", aggregateId: requestId,
        dedupeKey: "party:" + requestId + ":business-cancelled",
        payload: { requestId, partyOrderId: order.id, reason, wasPrepaid: item.prepaidAt !== null },
      },
    });
    return { requestId, cancelled: true, alreadyCancelled: false };
  });
}
