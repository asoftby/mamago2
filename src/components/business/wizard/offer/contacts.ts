import { classMayOmitPlace } from "./classOfferForm";
import { isValidOfferPhone } from "@/lib/offers/offerPhone";
import type { OfferFormData } from "./types";

function isValidUrl(url: string): boolean {
  try {
    new URL(url);
    return true;
  } catch {
    return false;
  }
}

function isValidPhone(phone: string): boolean {
  return isValidOfferPhone(phone);
}

export function isOfferManualContactsValid(data: OfferFormData): boolean {
  if (data.phone && !isValidPhone(data.phone)) return false;
  if (data.phone2 && !isValidPhone(data.phone2)) return false;
  if (data.phone3 && !isValidPhone(data.phone3)) return false;
  if (data.website && !isValidUrl(data.website)) return false;

  return data.socialLinks.every((link) => {
    if (!link.url || link.url.trim().length === 0) return false;
    return isValidUrl(link.url);
  });
}

export function isOfferContactsComplete(data: OfferFormData): boolean {
  if (!data.placeId) {
    if (classMayOmitPlace(data)) return isOfferManualContactsValid(data);
    return false;
  }

  if (data.contactSource === "place") {
    return true;
  }

  return isOfferManualContactsValid(data);
}

export { isValidPhone, isValidUrl };
