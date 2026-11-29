/**
 * Party offers (PARTY_PACKAGE / PARTY_SERVICE) are ordered through the birthday
 * builder, never through the generic Direct request or class booking flows.
 * One source of truth for the offer page and the builder deep link.
 */
export type PartyProductType = "PARTY_PACKAGE" | "PARTY_SERVICE";

export function isPartyProductType(value: string | null | undefined): value is PartyProductType {
  return value === "PARTY_PACKAGE" || value === "PARTY_SERVICE";
}

/** Query parameter the builder reads to preselect the offer as the party base. */
export const PARTY_BUILDER_BASE_PARAM = "base";

export function partyBuilderHref(citySlug: string, offerId: string): string {
  return "/" + encodeURIComponent(citySlug) + "/birthday/make?" + PARTY_BUILDER_BASE_PARAM + "=" +
    encodeURIComponent(offerId);
}

export function partyOfferFormatLabel(productType: PartyProductType): string {
  return productType === "PARTY_PACKAGE" ? "Праздник под ключ" : "Услуга для праздника";
}

export const PARTY_OFFER_PRIMARY_LABEL = "Заказать праздник";
