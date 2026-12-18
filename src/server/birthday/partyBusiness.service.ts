import { closeCompetingPartyRequests } from "./partyCompetingRequests";
import { isAllocationOverlapError } from "@/server/services/booking/resourceAllocation";
import { lockPartyRequestGroup } from "./partyRequestLock";
import { readPackageChangeScope } from "@/lib/birthday/packageChangeScope";
import { BookingKind, BookingStatus, PartyItemStatus, PartyOrderStatus, Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { PartyApiError, partyStartAt } from "./partyDraft.validation";
import { isPartyAttentionStage, type PartyBusinessReply } from "./partyBusiness.validation";
import { redactPartyContacts } from "./partyPrivacy";
import { isAutoConfirmMode } from "./partySelection";
import { verifyPartyOffers } from "./partyDraft.service";
import { clockMinutes, isFixedPriceReply } from "./partyFixedPrice";
import { requestPartyAddonsAfterAnchor } from "./partyAddonFanout";
import { isPartyConfirmationEnabled } from "./partyConfirmationFlag";
import {
  allocatePartyUnit, assertSomePartyUnitFree, lockAvailablePartyUnit, type PartyUnitWindow,
} from "./partyUnitAllocation";
import { partyRespondStatuses } from "./partyParallelAddons";


export async function listBusinessPartyRequests(businessId: string, onlyAttention = false) {
  const where: Prisma.BookingRequestWhereInput = {
    businessId, kind: BookingKind.PARTY,
    ...(onlyAttention ? { partyStage: { in: ["SENT", "AWAITING_RECONFIRM"] } } : {}),
  };
  const [rows, attentionCount] = await Promise.all([
    prisma.bookingRequest.findMany({
      where, take: 100, orderBy: [{ lastActivityAt: "desc" }, { id: "desc" }],
      select: {
        id: true, partyStage: true, status: true, createdAt: true,
        responseDueAt: true, firstResponseAt: true,
        requestedDate: true, requestedTime: true, adultsCount: true, childrenCount: true,
        childAge: true,
        offer: { select: { id: true, title: true } },
        partyOrderItem: {
          select: {
            id: true, role: true, category: true, note: true,
            partyOrder: {
              select: {
                id: true, citySlug: true, eventDate: true, timeFrom: true,
                timeTo: true, childrenCount: true, adultsCount: true,
                childAge: true, budgetByn: true, status: true,
              },
            },
          },
        },
        partyQuotes: {
          orderBy: { version: "desc" },
          select: {
            id: true, version: true, type: true, status: true, priceByn: true,
            includes: true, durationMinutes: true, changeReason: true,
            prepaymentTerms: true, cancellationTerms: true,
            declineReason: true, declineComment: true, validUntil: true,
            createdAt: true,
          },
        },
      },
    }),
    prisma.bookingRequest.count({
      where: { businessId, kind: BookingKind.PARTY,
        partyStage: { in: ["SENT", "AWAITING_RECONFIRM"] } },
    }),
  ]);
  // Deliberately do not select parent contactName/contactPhone/childName,
  // user relation, or private attachments. Business sees a service brief only.
  return {
    items: rows.map((row) => ({
      ...row,
      partyOrderItem: row.partyOrderItem
        ? { ...row.partyOrderItem, note: redactPartyContacts(row.partyOrderItem.note) }
        : null,
    })),
    attentionCount,
  };
}

export async function replyToPartyRequest(params: {
  businessId: string;
  actorUserId: string;
  requestId: string;
  idempotencyKey: string;
  input: PartyBusinessReply;
}) {
  const { businessId, actorUserId, requestId, idempotencyKey, input } = params;
  const existing = await prisma.bookingRequest.findFirst({
    where: { id: requestId, businessId, kind: BookingKind.PARTY },
    select: {
      id: true, createdAt: true, partyStage: true, lastActivityAt: true, bookingPriceSnapshot: true,
      firstResponseAt: true, responseDueAt: true, partyOrderItemId: true, offerId: true,
      partyOrderItem: {
        select: {
          id: true, role: true, status: true, offerPriceSnapshot: true,
          pricingMode: true, confirmedBookingRequestId: true,
          partyOrder: { select: {
            id: true, ownerUserId: true, citySlug: true, eventDate: true,
            timeFrom: true, timeTo: true, venueMode: true, status: true,
            childrenCount: true, adultsCount: true, childAge: true,
          } },
        },
      },
      partyQuotes: {
        orderBy: { version: "desc" }, take: 1,
        select: { id: true, version: true },
      },
    },
  });
  if (!existing) throw new PartyApiError(404, "Праздничная заявка не найдена");

  // Retry after a successful write returns the same quote even when the stage
  // has advanced. DB unique(bookingRequestId, idempotencyKey) is the final guard.
  const repeated = await prisma.partyQuote.findUnique({
    where: { bookingRequestId_idempotencyKey: { bookingRequestId: requestId, idempotencyKey } },
    select: { id: true, version: true, type: true, status: true },
  });
  if (repeated) return { requestId, quote: repeated, alreadyResponded: true };

  if (!isPartyAttentionStage(existing.partyStage) ||
      existing.partyStage !== input.expectedStage ||
      (existing.partyQuotes[0]?.version ?? 0) !== input.expectedQuoteVersion) {
    throw new PartyApiError(409, "Заявка уже изменилась. Обновите список");
  }
  const item = existing.partyOrderItem;
  const order = item?.partyOrder;
  const respondStatuses = item ? partyRespondStatuses(item.role === "ANCHOR") : [];
  if (!item || !order || order.status === PartyOrderStatus.CANCELLED || !respondStatuses.includes(order.status)) {
    throw new PartyApiError(409, "Праздник больше не принимает отклики");
  }
  const now = new Date();
  if (!existing.responseDueAt || existing.responseDueAt <= now) {
    throw new PartyApiError(410, "Срок ответа истёк");
  }
  if (!order.eventDate || !order.timeFrom) throw new PartyApiError(422, "Не задано время праздника");
  const startAt = partyStartAt(order.eventDate, order.timeFrom);
  // Narrowed copy for the transaction callback (add-on fan-out after auto-confirmation).
  const datedOrder = { ...order, eventDate: order.eventDate, timeFrom: order.timeFrom };
  if (startAt <= now) throw new PartyApiError(410, "Дата праздника уже прошла");
  const expiresAt = new Date(Math.min(now.getTime() + 24 * 3_600_000, startAt.getTime() - 3_600_000));
  if (input.type !== "DECLINED" && expiresAt <= now) {
    throw new PartyApiError(410, "Слишком поздно для предложения");
  }
  const version = (existing.partyQuotes[0]?.version ?? 0) + 1;
  const declined = input.type === "DECLINED";
  // A venue or package can only be confirmed against a resource (D-17). Say so now,
  // not after the parent has accepted an offer that cannot be confirmed.
  if (!declined && item.role === "ANCHOR" && (order.venueMode === "VENUE" || order.venueMode === "PACKAGE") &&
      (!existing.offerId || await prisma.bookingUnitOffer.count({
        where: { offerId: existing.offerId, bookingUnit: { businessId, status: "ACTIVE" } },
      }) === 0)) {
    throw new PartyApiError(422, "Добавьте ресурс для этой услуги в разделе «Ресурсы и расписание», иначе праздник нельзя подтвердить");
  }
  const packageScope = readPackageChangeScope(existing.bookingPriceSnapshot);
  if (packageScope && input.type === "AS_REQUESTED" &&
      (packageScope.requestedPrice.mode !== "EXACT" || packageScope.requestedPrice.amountByn === null ||
       !new Prisma.Decimal(packageScope.requestedPrice.amountByn).equals(input.priceByn))) {
    throw new PartyApiError(422, "Укажите новую стоимость и условия изменённого пакета");
  }
  const from = clockMinutes(order.timeFrom);
  const to = clockMinutes(order.timeTo);
  if (packageScope && input.type !== "DECLINED" && input.durationMinutes !== undefined &&
      (from === null || to === null || input.durationMinutes !== to - from)) {
    throw new PartyApiError(422, "Длительность изменённого пакета должна совпадать с выбранным временем. Для другого окна нужна новая заявка");
  }
  // With confirmations switched off the reply is still recorded, but only as a QUOTED offer.
  const fixedPrice = !packageScope && !declined && isPartyConfirmationEnabled() && isAutoConfirmMode(order.venueMode) &&
    !item.confirmedBookingRequestId && isFixedPriceReply({
      type: input.type, pricingMode: item.pricingMode, snapshot: item.offerPriceSnapshot,
      priceByn: input.priceByn, replyDurationMinutes: input.durationMinutes,
      orderDurationMinutes: from != null && to != null && to > from ? to - from : null,
    });
  // A performer is an exclusive BookingUnit. The system confirms on its own only when the
  // offer has exactly one active performer whose occupancy it can check and record;
  // otherwise the reply waits for a manual confirmation with an explicit unit choice.
  const performerUnits = fixedPrice && existing.offerId && order.timeTo
    ? await prisma.bookingUnitOffer.findMany({
        where: { offerId: existing.offerId, bookingUnit: { businessId, status: "ACTIVE" } },
        select: { bookingUnitId: true },
      })
    : [];
  const performerUnitId = performerUnits.length === 1 ? performerUnits[0].bookingUnitId : null;
  const autoConfirm = fixedPrice && performerUnitId !== null;
  const partyTimeTo = order.timeTo;

  try {
    return await prisma.$transaction(async (tx) => {
      // Lock competing requests before resources, consistently with confirmation/decisions.
      await lockPartyRequestGroup(tx, requestId);
      let performerWindow: PartyUnitWindow | null = null;
      // Automatic confirmation skips confirmPartyRequest, so repeat its live check:
      // a withdrawn or reassigned publication must not become a confirmed booking.
      if (autoConfirm) {
        const offerId = existing.offerId;
        const verified = offerId ? await verifyPartyOffers(order.citySlug, [offerId], tx) : null;
        if (!offerId || verified?.get(offerId)?.place?.ownerBusinessId !== businessId) {
          throw new PartyApiError(422, "Услуга больше не доступна у этого исполнителя");
        }
        // Same lock and checks as the business confirmation: the performer must be free
        // for the party time widened by prep/cleanup, or the reply is rejected (409).
        performerWindow = await lockAvailablePartyUnit(tx, {
          unitId: performerUnitId!, businessId, offerId,
          order: { ...datedOrder, timeTo: partyTimeTo! }, now,
        });
      } else if (input.type === "AS_REQUESTED" && !packageScope && existing.offerId && partyTimeTo) {
        await assertSomePartyUnitFree(tx, {
          businessId, offerId: existing.offerId, order: { ...datedOrder, timeTo: partyTimeTo }, now,
        });
      }
      // Compare-and-swap prevents two concurrent replies from both producing quotes.
      const claimed = await tx.bookingRequest.updateMany({
        where: {
          id: requestId, businessId, kind: BookingKind.PARTY,
          partyStage: input.expectedStage,
          lastActivityAt: existing.lastActivityAt,
          responseDueAt: { gt: now },
        },
        data: {
          partyStage: declined ? "DECLINED" : autoConfirm ? "CONFIRMED" : "QUOTED",
          ...(declined ? { status: BookingStatus.REJECTED, rejectedAt: now,
            partyCloseReason: "BUSINESS_DECLINED" } : autoConfirm ? {
            status: BookingStatus.CONFIRMED, partyCloseReason: null, responseDueAt: null,
          } : {
            status: BookingStatus.NEW,
            partyCloseReason: null,
          }),
          lastActivityAt: now,
          ...(existing.firstResponseAt ? {} : {
            firstResponseAt: now,
            responseTimeMinutes: Math.max(0, Math.round((now.getTime() - existing.createdAt.getTime()) / 60_000)),
          }),
        },
      });
      if (claimed.count !== 1) throw new PartyApiError(409, "Заявка уже изменена");
      // Keep the durable invitation in sync with its BookingRequest.
      // Retry/competing replies are rejected by the request CAS above.
      await tx.partyProviderInvite.updateMany({
        where: { bookingRequestId: requestId, status: "SENT" },
        data: {
          status: declined ? "DECLINED" : autoConfirm ? "CONFIRMED" : "QUOTED",
          ...(declined || autoConfirm ? { resolvedAt: now } : {}),
        },
      });


      // Lock the order after the request, matching the expiry worker lock order.
      // If the parent cancelled meanwhile, the transaction rolls back the claim.
      const orderClaim = await tx.partyOrder.updateMany({
        where: {
          id: order.id,
          status: { in: respondStatuses },
        },
        data: {
          version: { increment: 1 },
          ...(item.role === "ANCHOR" ? {
            status: declined ? PartyOrderStatus.NEEDS_ALTERNATIVE
              : autoConfirm ? PartyOrderStatus.ANCHOR_CONFIRMED : PartyOrderStatus.ANCHOR_PENDING,
          } : {}),
        },
      });
      if (orderClaim.count !== 1) throw new PartyApiError(409, "Праздник уже изменён");

      await tx.partyQuote.updateMany({
        where: { bookingRequestId: requestId, status: { in: ["ACTIVE", "ACCEPTED"] } },
        data: { status: "SUPERSEDED", decidedAt: now },
      });
      const quote = await tx.partyQuote.create({
        data: {
          bookingRequestId: requestId, version, idempotencyKey,
          respondedByUserId: actorUserId, type: input.type,
          status: declined ? "REJECTED" : autoConfirm ? "ACCEPTED" : "ACTIVE",
          ...(autoConfirm ? { decidedAt: now, decidedByUserId: null } : {}),
          ...(declined ? {
            declineReason: input.declineReason,
            declineComment: input.declineComment ?? null,
          } : {
            priceByn: new Prisma.Decimal(input.priceByn),
            includes: input.includes,
            durationMinutes: input.durationMinutes ?? null,
            prepaymentTerms: input.prepaymentTerms ?? null,
            cancellationTerms: input.cancellationTerms ?? null,
            changeReason: input.type === "MODIFIED" ? input.changeReason : null,
            validUntil: expiresAt,
          }),
        },
        select: { id: true, version: true, type: true, status: true },
      });
      if (autoConfirm) {
        // confirmedBookingRequestId is unique: a second confirmed request for the item cannot win.
        const confirmedItem = await tx.partyOrderItem.updateMany({
          where: { id: item.id, confirmedBookingRequestId: null },
          data: { status: PartyItemStatus.CONFIRMED, confirmedBookingRequestId: requestId },
        });
        if (confirmedItem.count !== 1) throw new PartyApiError(409, "Услуга уже подтверждена другой заявкой");
        await closeCompetingPartyRequests(tx, {
          itemId: item.id, winnerRequestId: requestId, partyOrderId: order.id, now,
        });
        await allocatePartyUnit(tx, {
          unitId: performerUnitId!, requestId, quoteId: quote.id, window: performerWindow!,
        });
        // An automatically confirmed anchor starts the add-on requests exactly like a
        // business confirmation does, in the same transaction.
        if (item.role === "ANCHOR") {
          await requestPartyAddonsAfterAnchor(tx, {
            order: datedOrder, anchorRequestId: requestId, now,
          });
        }
      } else {
        // A declined invitation does not close the service while another
        // candidate remains queued for an alternative attempt.
        const queuedAlternatives = declined ? await tx.partyProviderInvite.count({
          where: { partyOrderItemId: item.id, status: "QUEUED" },
        }) : 0;
        const otherActiveRequests = declined ? await tx.bookingRequest.count({
          where: {
            partyOrderItemId: item.id, id: { not: requestId }, kind: BookingKind.PARTY,
            status: BookingStatus.NEW,
            partyStage: { in: ["SENT", "QUOTED", "AWAITING_RECONFIRM"] },
          },
        }) : 0;
        // A late reply must not reopen a service that already has its provider.
        await tx.partyOrderItem.updateMany({
          where: { id: item.id, confirmedBookingRequestId: null },
          data: { status: declined
            ? queuedAlternatives > 0 || otherActiveRequests > 0
              ? PartyItemStatus.REQUESTED : PartyItemStatus.DECLINED
            : PartyItemStatus.NEEDS_DECISION },
        });
      }
      await tx.bookingActivity.create({
        data: {
          bookingId: requestId,
          type: declined ? "STATUS_CHANGED" : "QUOTE_SENT",
          actorType: "BUSINESS", actorId: actorUserId,
          payload: { quoteId: quote.id, version, type: input.type,
            fromStage: input.expectedStage,
            toStage: declined ? "DECLINED" : autoConfirm ? "CONFIRMED" : "QUOTED" },
        },
      });
      if (autoConfirm) {
        await tx.bookingActivity.create({
          data: {
            bookingId: requestId, type: "QUOTE_ACCEPTED", actorType: "SYSTEM",
            payload: { quoteId: quote.id, version, auto: true, rule: "FIXED_PRICE" },
          },
        });
      }
      await tx.partyOutbox.create({
        data: {
          eventType: declined ? "PARTY_REQUEST_DECLINED"
            : autoConfirm ? "PARTY_BOOKING_CONFIRMED" : "PARTY_QUOTE_SENT",
          aggregateId: requestId,
          dedupeKey: autoConfirm ? "party:" + requestId + ":confirmed"
            : "party:" + requestId + ":quote:" + quote.id,
          payload: { partyOrderId: order.id, requestId, quoteId: quote.id, userId: order.ownerUserId },
        },
      });
      return { requestId, quote, alreadyResponded: false };
    });
  } catch (error) {
    // The DB exclusion constraint is the final guard against a concurrent booking.
    if (isAllocationOverlapError(error)) throw new PartyApiError(409, "Исполнитель уже занят в это время");
    throw error;
  }
}
