import prisma from "@/lib/prisma";
import { applyRevisionToOffer, type OfferRevisionPayload } from "@/lib/offers/offerRevisionPayload";

/**
 * Single Prisma load for offer editor + wizard mapping.
 * Для автора (не админ/модератор) к живой строке применяются его ожидающие правки опубликованного оффера
 * (OfferRevision), чтобы редактор показывал предложенные значения. Админ/модератор видят живую версию.
 */
export async function loadOfferForWizard(offerId: string, options?: { viewerEditsLive?: boolean }) {
  const offer = await prisma.offer.findUnique({
    where: { id: offerId },
    include: {
      components: { where: { archivedAt: null }, orderBy: [{ position: "asc" }, { id: "asc" }],
        select: { id: true, title: true, category: true, isOptional: true, removalPolicy: true, removalCreditByn: true,
          priceDelta: true, addonMaxQuantity: true, addonDurationMinutes: true } },
      place: {
        select: {
          id: true,
          createdByUserId: true,
          ownerBusinessId: true,
          title: true,
          city: {
            select: {
              slug: true,
            },
          },
        },
      },
      classGroups: { orderBy: { position: "asc" }, include: { tariffs: { orderBy: { position: "asc" } } } },
      placements: {
        orderBy: { createdAt: "asc" },
      },
      categoryLinks: {
        orderBy: { sortOrder: "asc" },
      },
      offerBooking: {
        select: {
          externalKind: true,
          externalUrl: true,
          scheduleKind: true,
          timezone: true,
          rules: {
            select: { classGroupId: true, weekday: true, startMinutes: true, endMinutes: true, capacity: true, validFrom: true, validTo: true },
            orderBy: [{ startMinutes: "asc" }, { weekday: "asc" }],
          },
          exceptions: { select: { date: true }, orderBy: { date: "asc" } },
        },
      },
      sessions: {
        where: { isCancelled: false },
        select: { startAt: true, capacity: true },
        orderBy: { startAt: "asc" },
      },
      openingHours: {
        include: {
          rules: {
            include: {
              intervals: {
                orderBy: { sortOrder: "asc" },
              },
            },
          },
          exceptions: {
            include: {
              intervals: {
                orderBy: { sortOrder: "asc" },
              },
            },
          },
        },
      },
    },
  });

  if (!offer) {
    return { offer: null, offerForWizard: null, pendingRevision: null };
  }

  const pendingRevision = options?.viewerEditsLive
    ? null
    : await prisma.offerRevision.findFirst({
        where: { offerId, status: "PENDING" },
        select: { id: true, payload: true, changedFields: true },
      });

  const components = offer.components.map(row => ({
    id: row.id, title: row.title, category: row.category, removalPolicy: row.removalPolicy,
    removalCreditByn: row.removalCreditByn?.toFixed(2) ?? null,
    ...(row.isOptional ? { isOptional: true as const } : {}),
    ...(row.isOptional && row.addonMaxQuantity !== null ? { addon: {
      priceDeltaByn: row.priceDelta?.toFixed(2) ?? null, durationMinutes: row.addonDurationMinutes,
      maxQuantity: row.addonMaxQuantity,
    } } : {}),
  }));
  const wizardBase = { ...offer, components, packageComponentsBaseline: components };
  let offerForWizard = pendingRevision
    ? applyRevisionToOffer(wizardBase, pendingRevision.payload as OfferRevisionPayload)
    : wizardBase;

  // Ожидающая смена места: форме нужны данные нового места (название, город), а не только placeId.
  const pendingPlaceId = (pendingRevision?.payload as OfferRevisionPayload | undefined)?.placeId;
  if (typeof pendingPlaceId === "string" && pendingPlaceId !== offer.placeId) {
    const place = await prisma.place.findUnique({
      where: { id: pendingPlaceId },
      select: {
        id: true,
        createdByUserId: true,
        ownerBusinessId: true,
        title: true,
        city: { select: { slug: true } },
      },
    });
    if (place) offerForWizard = { ...offerForWizard, placeId: place.id, place };
  }

  return {
    offer,
    offerForWizard,
    pendingRevision: pendingRevision
      ? { id: pendingRevision.id, fields: pendingRevision.changedFields }
      : null,
  };
}
