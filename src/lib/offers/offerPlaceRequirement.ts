import type { OfferStatus } from "@prisma/client";

type OfferKindForPlace = { productType: string | null | undefined; classFormat: string | null | undefined };

/** Только занятие целиком онлайн можно показать без места; у офлайн и смешанных место обязательно. */
export function offerMayOmitPlace(offer: OfferKindForPlace): boolean {
  return offer.classFormat === "ONLINE"
    && (offer.productType === "REGULAR_ACTIVITY" || offer.productType === "ONE_TIME_ACTIVITY");
}

/**
 * Owner rule: a DRAFT Offer may temporarily exist without a Place, but
 * PENDING/PUBLISHED can only when the class is online-only. Every status-transition
 * path (business PATCH, submitOfferForModeration, approveOffer) must check this before writing.
 */
export function offerStatusRequiresPlace(status: OfferStatus, offer?: OfferKindForPlace): boolean {
  return (status === "PENDING" || status === "PUBLISHED") && !(offer && offerMayOmitPlace(offer));
}
