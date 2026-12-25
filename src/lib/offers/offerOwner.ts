/**
 * Владелец предложения. Обычно это бизнес места. Занятие только онлайн может быть без места,
 * тогда бизнес записан в самом предложении. Место всегда главнее: `Offer.ownerBusinessId`
 * используется, только пока места нет.
 */
export type OfferOwnerSource = {
  ownerBusinessId?: string | null;
  place?: { ownerBusinessId: string | null } | null;
};

export function offerOwnerBusinessId(offer: OfferOwnerSource): string | null {
  return offer.place ? offer.place.ownerBusinessId : offer.ownerBusinessId ?? null;
}

type AccessPlace = { createdByUserId: string; ownerBusinessId: string | null };

/** Объект для `canManagePlaceAsync`. Без места решает только членство в бизнесе, не авторство. */
export function offerAccessTarget(offer: { ownerBusinessId: string | null; place: AccessPlace | null }): AccessPlace | null {
  if (offer.place) return offer.place;
  return offer.ownerBusinessId ? { createdByUserId: "", ownerBusinessId: offer.ownerBusinessId } : null;
}
