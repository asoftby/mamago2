import { isCoordinatePlaceholderAddress } from "@/lib/place/placeAddressLabel";

/** Manual address and map position are independent; detach the old Google card. */
export function buildManualPlaceAddressPatch(value: string) {
  const formattedAddr = isCoordinatePlaceholderAddress(value) ? null : value.trim();
  return {
    formattedAddr,
    customAddress: formattedAddr,
    googlePlaceId: null,
    locationSource: "MANUAL" as const,
    addressJson: [],
    googleRating: null,
    googleUserRatingsTotal: null,
    googleReviewsSyncedAt: null,
    googleMapsUri: null,
    googleReviewsJson: { meta: { enabled: false, matchStatus: "DISABLED", disabledReason: "manual_location" } },
  };
}
