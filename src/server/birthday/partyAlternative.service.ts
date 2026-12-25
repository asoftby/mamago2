import "server-only";
import { BookingKind, BookingStatus, PartyItemRole, PartyOrderStatus, Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { assertPartyOrderWindow } from "./partyOrderWindow.service";
import { PartyApiError, partyStartAt, validateSubmissionWindow } from "./partyDraft.validation";
import { verifyPartyOffers } from "./partyDraft.service";
import { offerPriceSnapshot, partyAnchorProblem, partyRequirementsProblem } from "./partySelection";
import { partyAlternativeBlocker, OPEN_PARTY_STAGES } from "./partyAlternativeRules";

/**
 * The parent picks ONE other performer for a service that was declined, expired or
 * closed. Exactly one new request goes to the chosen business; nobody else is
 * contacted (the replenishment waves stay the only multi-seller path).
 * Idempotent through the order version: a repeated call with the same version
 * returns the request it already created.
 */
export async function choosePartyAlternative(input: {
  ownerUserId: string; partyId: string; itemId: string; offerId: string; expectedVersion: number;
}) {
  const now = new Date();
  return prisma.$transaction(async (tx) => {
    // Ownership first, without locks (AUDIT LX-14): nobody may hold FOR UPDATE on
    // rows of a party that is not theirs, nor on an item of another party.
    // Both links never change; the locked reads below re-check them.
    const owned = await tx.partyOrder.findFirst({
      where: { id: input.partyId, ownerUserId: input.ownerUserId },
      select: { items: { where: { id: input.itemId }, select: { id: true } } },
    });
    if (!owned) throw new PartyApiError(404, "Праздник не найден");
    if (owned.items.length === 0) throw new PartyApiError(404, "Услуга праздника не найдена");
    // Same lock order as cancellation, acceptance and expiry: requests, then the order.
    await tx.$queryRaw`
      SELECT br."id" FROM "BookingRequest" br
      WHERE br."partyOrderItemId" = ${input.itemId} AND br."kind" = 'PARTY'
      ORDER BY br."id" FOR UPDATE OF br`;
    await tx.$queryRaw`SELECT "id" FROM "PartyOrder" WHERE "id" = ${input.partyId} FOR UPDATE`;
    const order = await tx.partyOrder.findFirst({
      where: { id: input.partyId, ownerUserId: input.ownerUserId },
      select: {
        id: true, status: true, version: true, citySlug: true, venueMode: true,
        eventDate: true, timeFrom: true, timeTo: true,
        childrenCount: true, adultsCount: true, childAge: true,
      },
    });
    if (!order) throw new PartyApiError(404, "Праздник не найден");
    const item = await tx.partyOrderItem.findFirst({
      where: { id: input.itemId, partyOrderId: order.id },
      select: {
        id: true, role: true, status: true, category: true, note: true,
        confirmedBookingRequestId: true,
        includedItems: { select: { id: true }, take: 1 },
        providerInvites: { where: { status: { in: ["QUEUED", "SENT", "QUOTED", "ACCEPTED"] } },
          select: { id: true }, take: 1 },
        requests: { where: { kind: BookingKind.PARTY },
          select: { id: true, businessId: true, offerId: true, partyStage: true, responseDueAt: true } },
      },
    });
    if (!item) throw new PartyApiError(404, "Услуга праздника не найдена");

    if (order.version !== input.expectedVersion) {
      // Replay of a call that already succeeded: return the same request.
      const replay = item.requests.find((request) => request.offerId === input.offerId &&
        request.partyStage !== null && (OPEN_PARTY_STAGES as readonly string[]).includes(request.partyStage));
      if (replay) return { partyId: order.id, itemId: item.id, request: replay, alreadyRequested: true };
      throw new PartyApiError(409, "Праздник изменился. Обновите страницу");
    }
    const blocker = partyAlternativeBlocker({
      orderStatus: order.status, role: item.role, itemStatus: item.status,
      confirmed: item.confirmedBookingRequestId !== null,
      hasIncludedItems: item.includedItems.length > 0,
      hasActiveInvites: item.providerInvites.length > 0,
      openStages: item.requests.map((request) => request.partyStage),
    });
    if (blocker) throw new PartyApiError(409, blocker);
    if (!order.eventDate || !order.timeFrom || !order.timeTo ||
        order.childrenCount === null || order.adultsCount === null) {
      throw new PartyApiError(422, "Укажите дату, время и количество гостей");
    }
    const eventStart = partyStartAt(order.eventDate, order.timeFrom);
    const responseDueAt = validateSubmissionWindow(eventStart, now);

    const offer = (await verifyPartyOffers(order.citySlug, [input.offerId], tx)).get(input.offerId);
    const businessId = offer?.place?.ownerBusinessId;
    if (!offer || !businessId || offer.category !== item.category) {
      throw new PartyApiError(422, "Это предложение не подходит для замены");
    }
    await assertPartyOrderWindow(tx, offer.id, eventStart, now);
    if (item.requests.some((request) => request.businessId === businessId)) {
      throw new PartyApiError(422, "Этот исполнитель уже получал заявку. Выберите другого");
    }
    if (item.role === PartyItemRole.ANCHOR) {
      const anchorProblem = partyAnchorProblem(order.venueMode, offer);
      if (anchorProblem) throw new PartyApiError(422, anchorProblem);
    }
    const requirement = partyRequirementsProblem(offer,
      { childrenCount: order.childrenCount, childAge: order.childAge });
    if (requirement) throw new PartyApiError(422, requirement);

    const claimed = await tx.partyOrder.updateMany({
      where: { id: order.id, version: input.expectedVersion },
      data: {
        version: { increment: 1 },
        ...(item.role === PartyItemRole.ANCHOR ? { status: PartyOrderStatus.ANCHOR_PENDING } : {}),
      },
    });
    if (claimed.count !== 1) throw new PartyApiError(409, "Праздник изменился. Обновите страницу");

    const price = offerPriceSnapshot(offer);
    await tx.partyOrderItem.update({
      where: { id: item.id },
      data: {
        offerId: offer.id, businessId, status: "REQUESTED",
        offerPriceSnapshot: price == null ? null : new Prisma.Decimal(price),
        draftPriceModeSnapshot: offer.priceMode,
      },
    });
    const request = await tx.bookingRequest.create({
      data: {
        kind: BookingKind.PARTY, publicationType: "OFFER",
        userId: input.ownerUserId, businessId, offerId: offer.id, partyOrderItemId: item.id,
        partyStage: "SENT", status: BookingStatus.NEW,
        requestedDate: order.eventDate, requestedTime: order.timeFrom,
        adultsCount: order.adultsCount, childrenCount: order.childrenCount, childAge: order.childAge,
        customerName: null, customerPhone: null, customerComment: item.note, responseDueAt,
      },
      select: { id: true, businessId: true, offerId: true, partyStage: true, responseDueAt: true },
    });
    await tx.bookingActivity.create({
      data: {
        bookingId: request.id, type: "CREATED", actorType: "CUSTOMER", actorId: input.ownerUserId,
        payload: { source: "PARTY_ALTERNATIVE", partyOrderId: order.id, itemId: item.id },
      },
    });
    await tx.partyOutbox.create({
      data: {
        eventType: "PARTY_REQUEST_SENT", aggregateId: request.id,
        dedupeKey: "party:" + request.id + ":sent",
        payload: { requestId: request.id, businessId, partyOrderId: order.id, alternative: true },
      },
    });
    return { partyId: order.id, itemId: item.id, request, alreadyRequested: false };
  });
}
