import { isPartyConfirmationEnabled } from "./partyConfirmationFlag";
import { packageChangeScope } from "./partyPackageChange";
import { validatePackageAddonSnapshot } from "./partyPackageAddons";
import { partyDurationMinutes } from "@/features/birthday/builder/lib/partyDate";
import { PartyOrderStatus, Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { isNewRequestSectionPaused, NEW_REQUESTS_PAUSED_MESSAGE } from "@/lib/release/newRequestPause";
import { isDeferredPublicFeatureEnabled } from "@/lib/config/publicReleaseScope";
import { PartyApiError, partyStartAt, validateSubmissionWindow } from "./partyDraft.validation";
import { assertPartyOrderWindow } from "./partyOrderWindow.service";
import { verifyPartyOffers } from "./partyDraft.service";
import { partyAnchorProblem, partyRequirementsProblem } from "./partySelection";
import { redactPartyContacts } from "./partyPrivacy";
import { isParallelAddonCategory, isPartyParallelAddonsEnabled } from "./partyParallelAddons";
import { dispatchPlannedAddons } from "./partyAddonFanout";

/**
 * Submit only the anchor. No other service receives a request before
 * the venue/package seller responds and the parent accepts the quote.
 */
export async function submitPartyAnchor(
  ownerUserId: string,
  partyId: string,
  expectedVersion: number,
  idempotencyKey: string,
) {
  const now = new Date();
  const submitKey = partyId + ":" + idempotencyKey;
  const party = await prisma.partyOrder.findFirst({
    where: { id: partyId, ownerUserId },
    include: { items: { orderBy: { position: "asc" }, include: { offer: { select: { title: true } } } } },
  });
  if (!party) throw new PartyApiError(404, "Праздник не найден");
  if (party.status !== PartyOrderStatus.DRAFT) {
    if (party.submitKey === submitKey) {
      const existing = await prisma.bookingRequest.findFirst({
        where: { kind: "PARTY", partyOrderItem: { partyOrderId: partyId, role: "ANCHOR" } },
        select: { id: true, partyStage: true, responseDueAt: true },
      });
      if (existing) return { partyId, request: existing, alreadySubmitted: true };
    }
    throw new PartyApiError(409, "Праздник уже отправлен");
  }
  // A paused section refuses new submissions; already submitted parties
  // (the replay above and every later step) keep working.
  if (!isDeferredPublicFeatureEnabled("birthdayBuilder") || isNewRequestSectionPaused("birthday")) {
    throw new PartyApiError(503, NEW_REQUESTS_PAUSED_MESSAGE);
  }
  if (party.version !== expectedVersion) {
    throw new PartyApiError(409, "Черновик изменился. Обновите страницу");
  }

  const scope = packageChangeScope(party);
  if (scope && !isPartyConfirmationEnabled()) {
    throw new PartyApiError(422, "Согласование изменений пакета временно недоступно. Изменения сохранены в черновике");
  }
  const anchors = party.items.filter(item => item.role === "ANCHOR");
  const anchor = anchors[0];
  if (anchors.length !== 1 || !anchor || !anchor.offerId || !anchor.businessId) {
    throw new PartyApiError(422, "Выберите основное предложение праздника");
  }
  if (!party.eventDate || !party.timeFrom || !party.timeTo ||
      party.childrenCount == null || party.adultsCount == null ||
      !party.contactName?.trim() || !party.contactPhone?.trim()) {
    throw new PartyApiError(422, "Укажите дату, время, гостей и контакты");
  }
  if (party.timeTo <= party.timeFrom || party.childrenCount < 1 || party.adultsCount < 0) {
    throw new PartyApiError(422, "Проверьте длительность и количество гостей");
  }
  if (!/^\+?[0-9()\-\s]{7,24}$/.test(party.contactPhone.trim())) {
    throw new PartyApiError(422, "Некорректный контактный телефон");
  }
  if ((party.venueMode === "HOME" || party.venueMode === "OUTDOOR") && !party.venueAddress?.trim()) {
    throw new PartyApiError(422, "Укажите адрес, куда приехать исполнителю");
  }
  const eventStart = partyStartAt(party.eventDate, party.timeFrom);
  const responseDueAt = validateSubmissionWindow(eventStart, now);
  const verified = await verifyPartyOffers(party.citySlug, [anchor.offerId]);
  const published = verified.get(anchor.offerId);
  if (!published || published.place?.ownerBusinessId !== anchor.businessId) {
    throw new PartyApiError(422, "Выбранный исполнитель больше не доступен");
  }
  await assertPartyOrderWindow(prisma, anchor.offerId, eventStart, now);
  const anchorProblem = partyAnchorProblem(party.venueMode, published);
  if (anchorProblem) throw new PartyApiError(422, anchorProblem);
  // The builder filters by age and guests on the client; the server must not rely on it.
  const requirements = { childrenCount: party.childrenCount, childAge: party.childAge };
  const anchorRequirement = partyRequirementsProblem(published, requirements);
  if (anchorRequirement) throw new PartyApiError(422, anchorRequirement);
  const addonOffers = await prisma.offer.findMany({
    where: { partyOrderItems: { some: { partyOrderId: partyId, role: "STANDALONE" } } },
    select: {
      title: true, ageMinMonths: true, ageMaxMonths: true, minChildren: true, maxChildren: true,
    },
  });
  for (const addon of addonOffers) {
    const problem = partyRequirementsProblem(addon, requirements);
    if (problem) throw new PartyApiError(422, problem + ". Измените состав праздника");
  }

  // Capture narrowed values before the async transaction callback: TypeScript
  // correctly regards nullable Prisma model fields as potentially mutable.
  const anchorOfferId = anchor.offerId;
  const anchorBusinessId = anchor.businessId;
  const eventDate = party.eventDate;
  const partyTimeFrom = party.timeFrom;
  const partyTimeTo = party.timeTo;
  const childrenCount = party.childrenCount;
  const adultsCount = party.adultsCount;

  return prisma.$transaction(async (tx) => {
    // Claim the transition before any side effects. A second submit cannot
    // create another BookingRequest even if it arrives concurrently.
    const claimed = await tx.partyOrder.updateMany({
      where: { id: partyId, ownerUserId, version: expectedVersion, status: "DRAFT" },
      data: {
        status: "ANCHOR_PENDING",
        version: { increment: 1 },
        submittedAt: now,
        submitKey,
      },
    });
    if (claimed.count !== 1) {
      const current = await tx.partyOrder.findUnique({ where: { id: partyId } });
      if (current?.submitKey === submitKey) {
        const earlier = await tx.bookingRequest.findFirst({
          where: { kind: "PARTY", partyOrderItemId: anchor.id },
          select: { id: true, partyStage: true, responseDueAt: true },
        });
        if (earlier) return { partyId, request: earlier, alreadySubmitted: true };
      }
      throw new PartyApiError(409, "Заказ изменён или уже отправлен");
    }

    // Re-check publication under the submitting transaction: client snapshots
    // and the preflight query cannot authorize a currently withdrawn offer.
    if (party.packageAddonSnapshot !== null) {
      await tx.$queryRaw`SELECT "id" FROM "Offer" WHERE "id" = ${anchorOfferId} FOR UPDATE`;
    }
    const checked = await verifyPartyOffers(party.citySlug, [anchorOfferId], tx);
    const currentOffer = checked.get(anchorOfferId);
    if (!currentOffer || currentOffer.place?.ownerBusinessId !== anchorBusinessId ||
        partyAnchorProblem(party.venueMode, currentOffer)) {
      throw new PartyApiError(422, "Выбранный исполнитель больше не доступен");
    }

    validatePackageAddonSnapshot(party.packageAddonSnapshot, currentOffer, partyDurationMinutes(partyTimeFrom, partyTimeTo));

    const request = await tx.bookingRequest.create({
      data: {
        businessId: anchorBusinessId,
        userId: ownerUserId,
        publicationType: "OFFER",
        offerId: anchorOfferId,
        kind: "PARTY",
        partyOrderItemId: anchor.id,
        partyStage: "SENT",
        status: "NEW",
        requestedDate: eventDate,
        requestedTime: partyTimeFrom,
        customerName: null,
        customerPhone: null,
        adultsCount: adultsCount,
        childrenCount: childrenCount,
        childAge: party.childAge,
        // Parent contacts stay hidden until confirmation, also inside free-text wishes.
        customerComment: redactPartyContacts(anchor.note),
        ...(scope ? { bookingPriceSnapshot: scope as unknown as Prisma.InputJsonValue } : {}),
        responseDueAt,
      },
      select: { id: true, partyStage: true, responseDueAt: true },
    });
    await tx.partyOrderItem.update({
      where: { id: anchor.id },
      data: { status: "REQUESTED" },
    });
    await tx.bookingActivity.create({
      data: {
        bookingId: request.id, type: "CREATED", actorType: "SYSTEM",
        payload: { source: "BIRTHDAY_CONSTRUCTOR", partyOrderId: partyId },
      },
    });
    // Delivery is deliberately asynchronous and must not be attempted here.
    // PR 5 adds the PartyOutbox dispatcher using existing NotificationDelivery.
    await tx.partyOutbox.create({
      data: {
        eventType: "PARTY_REQUEST_SENT",
        aggregateId: request.id,
        dedupeKey: "party:" + request.id + ":sent",
        payload: {
          requestId: request.id,
          packageChange: scope !== null,
          businessId: anchorBusinessId,
          partyOrderId: partyId,
          category: anchor.category,
          eventDate: eventDate.toISOString().slice(0, 10),
          timeFrom: partyTimeFrom,
          timeTo: partyTimeTo,
          childrenCount: childrenCount,
          adultsCount: adultsCount,
        },
      },
    });
    // Wave 3.2: independent add-ons go out together with the main service (flag, off by default).
    if (isPartyParallelAddonsEnabled()) {
      const parallel = party.items.filter(item => item.role === "STANDALONE" && item.status === "PLANNED" &&
        isParallelAddonCategory(item.category));
      if (parallel.length > 0) {
        await dispatchPlannedAddons(tx, {
          order: { id: partyId, ownerUserId, citySlug: party.citySlug, eventDate, timeFrom: partyTimeFrom,
            childrenCount, adultsCount, childAge: party.childAge },
          addons: parallel.map(item => ({ id: item.id, offerId: item.offerId, businessId: item.businessId })),
          now, trigger: { parallelWithAnchor: request.id },
        });
      }
    }
    return { partyId, request, alreadySubmitted: false };
  });
}
