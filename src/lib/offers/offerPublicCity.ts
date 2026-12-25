import { DEFAULT_CITY_SLUG } from "@/lib/city/resolveCityContext";
import { offerMayOmitPlace } from "@/lib/offers/offerPlaceRequirement";

/**
 * Город для канонической ссылки предложения. Занятие только онлайн без места открывается
 * в любом городе, поэтому для поиска у него один адрес: в городе по умолчанию.
 */
export function offerPublicCitySlug(offer: {
  productType: string | null | undefined;
  classFormat: string | null | undefined;
  place?: { city?: { slug: string } | null } | null;
}): string | null {
  if (offer.place) return offer.place.city?.slug ?? null;
  return offerMayOmitPlace({ productType: offer.productType, classFormat: offer.classFormat }) ? DEFAULT_CITY_SLUG : null;
}
