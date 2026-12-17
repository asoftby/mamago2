import type { OfferPageData } from "@/lib/offer/offerPageTypes";

/**
 * A public offer offers its primary button only when the click leads somewhere:
 * the party builder, class slots, an external link, a class request form, a
 * caller-provided action, camp shifts or a phone. Otherwise the button could
 * only show «приём заявок не подключён», a dead end for the parent.
 */
export function hasReachableOfferPrimaryAction(input: {
  data: Pick<OfferPageData, "hasPrimaryAction" | "classSlotBookingEnabled" | "resolvedCta" | "cta">;
  partyHref: string | null;
  isClassOffer: boolean;
  hasDirectRequest: boolean;
  hasCustomPrimary: boolean;
  shiftCount: number;
}): boolean {
  const { data } = input;
  if (data.hasPrimaryAction === false) return false;
  return Boolean(
    input.partyHref ||
    data.classSlotBookingEnabled ||
    data.resolvedCta?.actionKind === "EXTERNAL" ||
    (input.isClassOffer && input.hasDirectRequest) ||
    input.hasCustomPrimary ||
    input.shiftCount > 0 ||
    (data.cta.phones?.length ?? 0) > 0 ||
    data.cta.phone?.replace(/[^\d+]/g, ""),
  );
}

/** «билет» fits a visit; a class, a party or a price with its own unit gets no suffix. */
export function offerStickyPriceSuffix(input: {
  isPartyOffer: boolean;
  isClassOffer: boolean;
  priceUnit?: string | null;
}): null | undefined {
  return input.isPartyOffer || input.isClassOffer || input.priceUnit?.trim() ? null : undefined;
}
