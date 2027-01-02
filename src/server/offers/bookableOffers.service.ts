import "server-only";

import { prisma } from "@/lib/prisma";
import { offerOwnerBusinessId } from "@/lib/offers/offerOwner";
import { isPartyProductType, partyTakesDirectRequest } from "@/lib/birthday/partyOfferCta";
import { isDeferredPublicFeatureEnabled } from "@/lib/config/publicReleaseScope";
import { isNewRequestSectionPaused } from "@/lib/release/newRequestPause";

/**
 * Единственное правило кнопки «Записаться» на карточке предложения в списках: кнопка есть,
 * когда действие очевидно — настроено расписание, включена заявка, есть ссылка организатора
 * или это праздничное предложение.
 * Один запрос на весь список.
 */
export async function loadBookableOfferIds(offerIds: readonly string[], now = new Date()): Promise<Set<string>> {
  if (offerIds.length === 0) return new Set();
  const today = new Date(now.toISOString().slice(0, 10));
  const offers = await prisma.offer.findMany({
    where: { id: { in: [...offerIds] } },
    select: {
      id: true, bookingEnabled: true, bookingMode: true, ownerBusinessId: true,
      productType: true,
      place: { select: { ownerBusinessId: true } },
      offerBooking: {
        select: { externalUrl: true, rules: { where: { OR: [{ validTo: null }, { validTo: { gte: today } }] }, select: { id: true }, take: 1 } },
      },
      bookingUnitOffers: { where: { bookingUnit: { status: "ACTIVE", rules: { some: {} } } }, select: { offerId: true }, take: 1 },
      sessions: { where: { isCancelled: false, startAt: { gte: now } }, select: { id: true }, take: 1 },
    },
  });
  const builder = isDeferredPublicFeatureEnabled("birthdayBuilder");
  const partyRequests = !isNewRequestSectionPaused("birthday");
  return new Set(offers.filter((offer) => {
    // То же правило, что на странице предложения: праздник можно добавить в сценарий или заказать отдельно.
    if (isPartyProductType(offer.productType) && offerOwnerBusinessId(offer) &&
      (builder || (partyRequests && partyTakesDirectRequest(offer.bookingMode)))) return true;
    if (offer.bookingMode === "NONE") return false;
    if (offer.bookingMode === "EXTERNAL") return Boolean(offer.offerBooking?.externalUrl?.trim());
    if (!offerOwnerBusinessId(offer)) return false;
    const scheduled = Boolean(offer.offerBooking?.rules.length || offer.bookingUnitOffers.length || offer.sessions.length);
    return scheduled || (offer.bookingEnabled && offer.bookingMode === "REQUEST_ONLY");
  }).map((offer) => offer.id));
}
