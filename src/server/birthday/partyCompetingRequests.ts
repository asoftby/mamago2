import { BookingKind, BookingStatus, type Prisma } from "@prisma/client";
import { PartyApiError } from "./partyDraft.validation";

/**
 * One provider per party item: once a request is CONFIRMED, every other open
 * request for the same item is closed in the same transaction. Both
 * confirmation paths (business and automatic) use this, under the request-group
 * lock of the winner.
 */
export async function closeCompetingPartyRequests(
  tx: Prisma.TransactionClient,
  input: { itemId: string; winnerRequestId: string; partyOrderId: string; now: Date },
): Promise<void> {
  const { itemId, winnerRequestId, partyOrderId, now } = input;
  const competing = await tx.bookingRequest.findMany({
    where: { partyOrderItemId: itemId, kind: BookingKind.PARTY,
      id: { not: winnerRequestId }, status: BookingStatus.NEW,
      partyStage: { in: ["SENT", "QUOTED", "AWAITING_RECONFIRM"] } },
    select: { id: true },
  });
  for (const sibling of competing) {
    const closed = await tx.bookingRequest.updateMany({
      where: { id: sibling.id, status: BookingStatus.NEW,
        partyStage: { in: ["SENT", "QUOTED", "AWAITING_RECONFIRM"] } },
      data: { status: BookingStatus.CANCELLED, partyStage: "NOT_ACCEPTED",
        partyCloseReason: "NOT_SELECTED", responseDueAt: null, lastActivityAt: now },
    });
    if (closed.count !== 1) throw new PartyApiError(409, "Конкурирующая заявка изменилась");
    await tx.partyQuote.updateMany({
      where: { bookingRequestId: sibling.id, status: { in: ["ACTIVE", "ACCEPTED"] } },
      data: { status: "WITHDRAWN", decidedAt: now },
    });
    await tx.bookingActivity.create({
      data: { bookingId: sibling.id, type: "REQUEST_WITHDRAWN", actorType: "SYSTEM",
        payload: { reason: "NOT_SELECTED", winningRequestId: winnerRequestId } },
    });
    await tx.partyOutbox.create({
      data: { eventType: "PARTY_REQUEST_CANCELLED", aggregateId: sibling.id,
        dedupeKey: "party:" + sibling.id + ":not-selected",
        payload: { requestId: sibling.id, partyOrderId, reason: "NOT_SELECTED" } },
    });
  }
}
