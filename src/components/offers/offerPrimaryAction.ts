import type { OfferPageData } from "@/lib/offer/offerPageTypes";
import type { ClassCardAction } from "@/lib/offers/classCard";

/** A class without online booking has an enquiry, not a booking request. */
export function resolveClassRequestFallback(input: {
  isClassOffer: boolean;
  hasDirectRequest: boolean;
  action?: ClassCardAction | null;
}): "BOOKING" | "DIRECT" | null {
  if (!input.isClassOffer || !input.hasDirectRequest) return null;
  if (input.action === "SLOTS" || input.action === "REQUEST") return "BOOKING";
  if (input.action === "PAGE" || input.action == null) return "DIRECT";
  return null;
}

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
  if (input.partyHref || data.classSlotBookingEnabled) return true;
  // Match handlePrimary's precedence: an external action returns immediately.
  // Legacy or invalid URLs can resolve to EXTERNAL without an available target,
  // so never expose a dead button or fall through to a later action.
  if (data.resolvedCta?.actionKind === "EXTERNAL") {
    return data.resolvedCta.availability === "AVAILABLE" &&
      Boolean(data.resolvedCta.externalTarget?.href?.trim());
  }
  return Boolean(
    (input.isClassOffer && input.hasDirectRequest) ||
    input.hasCustomPrimary ||
    input.shiftCount > 0 ||
    ((data.cta.phones?.length ?? 0) > 1 && data.cta.phones?.some((phone) => /\d/.test(phone.value))) ||
    /\d/.test(data.cta.phone ?? ""),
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
