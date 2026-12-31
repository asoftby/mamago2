import type { OfferPageData } from "@/lib/offer/offerPageTypes";
import type { OfferProductType } from "@/lib/offers/offer-types/registry";

export function collectionOfferTypeLabel(productType: OfferProductType | null | undefined, legacyType: OfferPageData["offerType"]): string {
  switch (productType) {
    case "PLACE_VISIT": return "Посещение места";
    case "ONE_TIME_ACTIVITY": return "Занятие";
    case "REGULAR_ACTIVITY": return "Занятия";
    case "CAMP": return "Лагерь";
    case "PARTY_SERVICE": return "Услуга для праздника";
    case "PARTY_PACKAGE": return "Праздник под ключ";
    default: return legacyType === "CAMP" ? "Лагерь" : legacyType === "REGULAR" ? "Программа" : "Предложение";
  }
}
