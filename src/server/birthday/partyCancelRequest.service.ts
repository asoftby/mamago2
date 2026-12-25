import "server-only";
import { BookingKind, PartyOrderStatus } from "@prisma/client";
import prisma from "@/lib/prisma";
import { PartyApiError } from "./partyDraft.validation";
import { partyCancelBlocker } from "./partyCancelRules";

/**
 * After a performer confirmed, the parent cannot cancel unilaterally: the
 * performer's own terms apply. This only tells every confirming business that
 * the parent asks to cancel. No status, allocation or money changes here.
 * Repeated presses are no-ops through the outbox dedupe key.
 */
export async function requestPartyCancellation(input: {
  ownerUserId: string; partyId: string; comment: string | null;
}) {
  return prisma.$transaction(async (tx) => {
    // Lock order matches the business cancel (request first, party second); the reverse
    // order deadlocks when both cancel the same booking.
    await tx.$queryRaw`
      SELECT r."id" FROM "BookingRequest" r
      JOIN "PartyOrderItem" i ON i."confirmedBookingRequestId" = r."id"
      JOIN "PartyOrder" o ON o."id" = i."partyOrderId"
      WHERE o."id" = ${input.partyId} AND o."ownerUserId" = ${input.ownerUserId}
      ORDER BY r."id" FOR KEY SHARE OF r`;
    await tx.$queryRaw`SELECT "id" FROM "PartyOrder" WHERE "id" = ${input.partyId} FOR UPDATE`;
    const order = await tx.partyOrder.findFirst({
      where: { id: input.partyId, ownerUserId: input.ownerUserId },
      select: {
        id: true, status: true,
        items: { select: { id: true, status: true, confirmedBookingRequestId: true } },
      },
    });
    if (!order) throw new PartyApiError(404, "Праздник не найден");
    if (order.status === PartyOrderStatus.CANCELLED) throw new PartyApiError(409, "Праздник уже отменён");
    if (order.status === PartyOrderStatus.COMPLETED) throw new PartyApiError(409, "Праздник уже прошёл");
    if (!partyCancelBlocker(order)) {
      throw new PartyApiError(409, "Подтверждённых услуг нет: праздник можно отменить сразу");
    }
    const requestIds = order.items.flatMap((item) => item.confirmedBookingRequestId ? [item.confirmedBookingRequestId] : []);
    const requests = await tx.bookingRequest.findMany({
      where: { id: { in: requestIds }, kind: BookingKind.PARTY, partyStage: "CONFIRMED" },
      select: { id: true },
    });
    const created = await tx.partyOutbox.createMany({
      data: requests.map((request) => ({
        eventType: "PARTY_CANCEL_REQUESTED", aggregateId: request.id,
        dedupeKey: "party:" + request.id + ":cancel-requested",
        payload: { requestId: request.id, partyOrderId: order.id },
      })),
      skipDuplicates: true,
    });
    if (created.count > 0) {
      await tx.bookingActivity.createMany({
        data: requests.map((request) => ({
          bookingId: request.id, type: "COMMENT_ADDED" as const, actorType: "CUSTOMER" as const,
          actorId: input.ownerUserId,
          payload: { kind: "CANCEL_REQUESTED", partyOrderId: order.id, comment: input.comment },
        })),
      });
    }
    return { partyId: order.id, notified: requests.length, alreadyRequested: created.count === 0 };
  });
}
