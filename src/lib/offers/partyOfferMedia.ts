import { isPartyProductType } from "@/lib/birthday/partyOfferCta";
import { parseVideoUrl } from "@/lib/media/parseVideoUrl";

/**
 * Media rules of the party offer wizard (PARTY_SERVICE / PARTY_PACKAGE), shared by the
 * client and the business offer API:
 * - a cover image is required to submit or publish;
 * - cover and gallery URLs are our media route or https only (no data:, javascript:, http:);
 * - a video link must be a supported provider (YouTube, Instagram);
 * - a gallery of 3+ photos and a video link are recommendations, never blockers.
 * Hall (BookingUnit) photos are out of scope: the model has no media owner yet.
 * Existing publications are never re-validated on read.
 */

export const PARTY_COVER_REQUIRED_ERROR = "Добавьте обложку предложения: без неё отправить на модерацию нельзя";
export const PARTY_MEDIA_URL_ERROR = "Фото должно быть загружено через mamaGo или доступно по ссылке https";
export const PARTY_VIDEO_URL_ERROR = "Ссылка на видео: YouTube или Instagram (Reels, пост)";
export const PARTY_GALLERY_RECOMMENDED_MIN = 3;

/**
 * Kill switch for DEV testing: NEXT_PUBLIC_PARTY_STRICT_MEDIA=false turns these rules off.
 * Unset or any other value: on. Read directly so Next.js inlines it into the client bundle.
 */
export function isPartyStrictMediaEnabled(): boolean {
  return process.env.NEXT_PUBLIC_PARTY_STRICT_MEDIA?.trim().toLowerCase() !== "false";
}

export function usesPartyStrictMedia(productType: string | null | undefined): boolean {
  return isPartyProductType(productType) && isPartyStrictMediaEnabled();
}

const APP_MEDIA_PREFIX = "/api/media/";

/** Our uploaded media (/api/media/..., relative or absolute) or an absolute https URL. */
export function isSafeOfferMediaUrl(value: string | null | undefined): boolean {
  const url = typeof value === "string" ? value.trim() : "";
  if (!url || /[\s\\]/.test(url)) return false;
  if (url.startsWith("/")) {
    return url.startsWith(APP_MEDIA_PREFIX) && !url.startsWith("//") && !url.split(/[?#]/)[0].split("/").includes("..");
  }
  try {
    const parsed = new URL(url);
    if (!parsed.hostname || parsed.username || parsed.password) return false;
    // Stored app media may be absolute with another host (see isAppMediaUrl), including local http.
    return parsed.protocol === "https:" || (parsed.protocol === "http:" && parsed.pathname.startsWith(APP_MEDIA_PREFIX));
  } catch {
    return false;
  }
}

export class PartyOfferMediaError extends Error {
  readonly code = "INVALID_PARTY_MEDIA";
  constructor(message: string) {
    super(message);
    this.name = "PartyOfferMediaError";
  }
}

/** Every save (draft included): the media a request carries must be safe. */
export function assertPartyOfferPayloadMedia(input: {
  productType: string | null | undefined;
  coverImage?: string | null;
  gallery?: ReadonlyArray<string>;
  videoUrl?: string | null;
}): void {
  if (!usesPartyStrictMedia(input.productType)) return;
  if (input.coverImage && !isSafeOfferMediaUrl(input.coverImage)) throw new PartyOfferMediaError(PARTY_MEDIA_URL_ERROR);
  if (input.gallery?.some((url) => !isSafeOfferMediaUrl(url))) throw new PartyOfferMediaError(PARTY_MEDIA_URL_ERROR);
  if (input.videoUrl && !parseVideoUrl(input.videoUrl)) throw new PartyOfferMediaError(PARTY_VIDEO_URL_ERROR);
}

/** Submit / publish: the resulting offer must have a cover. */
export function assertPartyOfferSubmittableMedia(input: {
  productType: string | null | undefined;
  coverImage: string | null | undefined;
}): void {
  if (!usesPartyStrictMedia(input.productType)) return;
  if (!input.coverImage?.trim()) throw new PartyOfferMediaError(PARTY_COVER_REQUIRED_ERROR);
}

/** Non-blocking hints for the review step. */
export function getPartyMediaRecommendations(input: {
  productType: string | null | undefined;
  gallery: ReadonlyArray<string>;
  videoUrl?: string | null;
}): string[] {
  if (!usesPartyStrictMedia(input.productType)) return [];
  const hints: string[] = [];
  if (input.gallery.length < PARTY_GALLERY_RECOMMENDED_MIN) {
    hints.push(`Добавьте в галерею от ${PARTY_GALLERY_RECOMMENDED_MIN} фото: так родителям проще выбрать`);
  }
  if (!input.videoUrl?.trim()) hints.push("Добавьте ссылку на видео (YouTube или Instagram)");
  return hints;
}

/* ---------- Hall (BookingUnit) media ---------- */

export const HALL_MAX_GALLERY_IMAGES = 20;
export const HALL_MAX_VIDEO_URLS = 5;
export const HALL_COVER_REQUIRED_ERROR = "Добавьте обложку каждому активному залу: без неё отправить на модерацию нельзя";

export type HallMediaInput = {
  coverImage: string | null;
  galleryImages: string[];
  videoUrls: string[];
};

/** Error text for a hall media payload, or null when it is acceptable. Always enforced (security). */
export function getHallMediaInputError(input: HallMediaInput): string | null {
  if (input.galleryImages.length > HALL_MAX_GALLERY_IMAGES) return `В галерее зала не больше ${HALL_MAX_GALLERY_IMAGES} фото`;
  if (input.videoUrls.length > HALL_MAX_VIDEO_URLS) return `Не больше ${HALL_MAX_VIDEO_URLS} ссылок на видео`;
  if (input.coverImage !== null && !isSafeOfferMediaUrl(input.coverImage)) return PARTY_MEDIA_URL_ERROR;
  if (input.galleryImages.some((url) => !isSafeOfferMediaUrl(url))) return PARTY_MEDIA_URL_ERROR;
  if (input.videoUrls.some((url) => !parseVideoUrl(url))) return PARTY_VIDEO_URL_ERROR;
  return null;
}

/** Venue offers (PARTY_SERVICE with category VENUE) need a cover on every active linked hall to submit. */
export function partyOfferRequiresHallCovers(input: {
  productType: string | null | undefined;
  category: string | null | undefined;
}): boolean {
  return input.productType === "PARTY_SERVICE" && input.category === "VENUE" && isPartyStrictMediaEnabled();
}
