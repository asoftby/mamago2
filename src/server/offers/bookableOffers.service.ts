import "server-only";

import { prisma } from "@/lib/prisma";
import { offerOwnerBusinessId } from "@/lib/offers/offerOwner";

/**
 * Единственное правило кнопки «Записаться» на карточке предложения в списках: кнопка есть,
 * когда действие очевидно — настроено расписание, включена заявка или есть ссылка организатора.
 * Один запрос на весь список.
 */
export async function loadBookableOfferIds(offerIds: readonly string[], now = new Date()): Promise<Set<string>> {
  if (offerIds.length === 0) return new Set();
  const today = new Date(now.toISOString().slice(0, 10));
  const offers = await prisma.offer.findMany({
    where: { id: { in: [...offerIds] } },
    select: {
      id: true, bookingEnabled: true, bookingMode: true, ownerBusinessId: true,
      place: { select: { ownerBusinessId: true } },
      offerBooking: {
        select: { externalUrl: true, rules: { where: { OR: [{ validTo: null }, { validTo: { gte: today } }] }, select: { id: true }, take: 1 } },
      },
      bookingUnitOffers: { where: { bookingUnit: { status: "ACTIVE", rules: { some: {} } } }, select: { offerId: true }, take: 1 },
      sessions: { where: { isCancelled: false, startAt: { gte: now } }, select: { id: true }, take: 1 },
    },
  });
  return new Set(offers.filter((offer) => {
    if (offer.bookingMode === "NONE") return false;
    if (offer.bookingMode === "EXTERNAL") return Boolean(offer.offerBooking?.externalUrl?.trim());
    if (!offerOwnerBusinessId(offer)) return false;
    const scheduled = Boolean(offer.offerBooking?.rules.length || offer.bookingUnitOffers.length || offer.sessions.length);
    return scheduled || (offer.bookingEnabled && offer.bookingMode === "REQUEST_ONLY");
  }).map((offer) => offer.id));
}
