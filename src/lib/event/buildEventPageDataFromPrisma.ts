import type { ActivityFormat, EventVenueKind } from "@prisma/client";
import { eventAgeRuleFromActivity } from "@/lib/booking/bookingParticipants";
import { getEventSeatPolicy } from "@/lib/booking/eventSeatPolicy";
import type { Intent } from "@/lib/intent";
import { DEFAULT_CITY_HUB_PATH } from "@/lib/intent";
import type { MediaGalleryItem } from "@/lib/media/galleryTypes";
import { parseVideoUrl } from "@/lib/media/parseVideoUrl";
import { extractPlainTextFromHtml } from "@/lib/richtext/utils";
import { sanitizeRichContent } from "@/components/content/richContentHtml";
import { pickReadableAddress } from "@/lib/place/placeAddressLabel";
import { resolvePlaceLogoUrl } from "@/lib/place/resolvePlaceLogoImage";
import { resolveActivityCoverUrl } from "@/lib/event/resolveActivityCoverUrl";
import { BYN_SYMBOL, formatPrice, formatPriceAmount, formatPriceFrom, formatPriceRange } from "@/lib/formatters/format-price";
import { getLocalDateKey, localWallClockToUtc } from "@/lib/date/localDateKey";
import { requestOnlyAllowsFreeDate, requestOnlyFreeDateKeys } from "@/lib/event/requestOnlyBookingDates";
import { eventBookingSlotKey, getEventBookingSchedule } from "./eventBookingSchedule";
import { formatHHMM } from "@/lib/formatters/date";
import type { EventPageData } from "./eventPageTypes";
import {
  getActivityFormatDetailLabel,
  getActivityFormatLabel,
} from "@/domain/activities/activity-format";
import { ageBoundsFromActivityFields, ageFromPlusBadgeFromAgeTags } from "@/lib/event/activityAgeBounds";
import { formatAgeTagsCompact } from "@/lib/config/ages";
import { getActivityDateDisplay } from "@/lib/event/getActivityDateDisplay";
import { getNormalizedPhones, type NormalizedPhone } from "@/lib/phones/normalizePhones";
import { normalizeFaqItems } from "@/lib/faq/faqItems";
import { resolveCanonicalCta } from "@/lib/cta-platform";
import { normalizeSessionTicketUrl } from "./sessionTicketUrl";
import { decorateStoredTicketLink } from "@/lib/abws/saleframeUrl";
import { normalizeSessionTitle } from "@/lib/event/sessionTitle";

const FALLBACK_POSTER = "/og-default.jpg";

/**
 * Minimal activity shape for {@link buildEventPageDataFromPrismaActivity}
 * (matches a typical Prisma `include` for preview / public mapping).
 */
export type ActivityForEventPageInput = {
  /** Город листинга (публичная страница города) — для аналитики */
  cityId?: string | null;
  id: string;
  /** Публичный slug (может отсутствовать у черновика) */
  slug?: string | null;
  title: string;
  shortDesc: string;
  description: string | null;
  format: ActivityFormat;
  ageTags: string[];
  agePolicy: import("@prisma/client").AgePolicy;
  /** Сохранённые границы возраста в месяцах (для правила возраста в окне записи). */
  ageMinMonths?: number | null;
  ageMaxMonths?: number | null;
  priceText: string | null;
  priceFrom: number | null;
  currency: string | null;
  priceDetails: string | null;
  faqItems?: unknown | null;
  scheduleJson?: unknown | null;
  /** Серверная запись (режим «Оставить заявку» включает REQUEST_ONLY). */
  businessId?: string | null;
  bookingEnabled?: boolean | null;
  bookingMode?: string | null;
  /** Режим расписания: для заявки без сеансов решает, можно ли выбрать день. */
  scheduleMode?: string | null;
  /** Public loader evaluates expiry against the full session relation. */
  bookingClosedAsPast?: boolean;
  /** No future session remains for a fixed schedule with a recorded withdrawal. */
  externalPurchaseClosed?: boolean;
  /** Денормализованный URL обложки; может дублировать запись по coverImageId в images */
  coverImageUrl: string | null;
  /** Primary media asset id for cover image. */
  coverImageId?: string | null;
  coverImage?: { width: number | null; height: number | null } | null;
  images: Array<{
    id: string;
    url: string;
    mediaAssetId?: string | null;
    width?: number | null;
    height?: number | null;
  }>;
  sessions: Array<{ id: string; startsAt: Date; isSaleOpen?: boolean | null; withdrawnAt?: Date | null; title?: string | null; buyUrl?: string | null }>;
  /** Контактные телефоны события (собственные, до фоллбэка на площадку) */
  phone?: string | null;
  phoneLabel?: string | null;
  phone2?: string | null;
  phone2Label?: string | null;
  phone3?: string | null;
  phone3Label?: string | null;
  place: {
    id: string;
    slug: string | null;
    title: string;
    formattedAddr: string | null;
    customAddress: string | null;
    shortAddress?: string | null;
    lat: number | null;
    lng: number | null;
    logoImageId?: string | null;
    logoUrl?: string;
    images?: Array<{ id: string; url: string; kind: string }>;
    districtManual: { name: string } | null;
    districtAuto: { name: string } | null;
    metroManual: { name: string } | null;
    metroAuto: { name: string } | null;
    city: { slug: string } | null;
    phone?: string | null;
    phoneLabel?: string | null;
    phone2?: string | null;
    phone2Label?: string | null;
    phone3?: string | null;
    phone3Label?: string | null;
    website?: string | null;
    instagramUrl?: string | null;
  } | null;
  venue: {
    kind: EventVenueKind;
    title: string | null;
    addressLine: string | null;
    city?: { slug: string } | null;
    place: {
      id: string;
      slug: string | null;
      title: string;
      formattedAddr: string | null;
      customAddress: string | null;
      shortAddress?: string | null;
      lat: number | null;
      lng: number | null;
      logoImageId: string | null;
      logoUrl?: string;
      images: Array<{ id: string; url: string; kind: string }>;
      districtManual: { name: string } | null;
      districtAuto: { name: string } | null;
      metroManual: { name: string } | null;
      metroAuto: { name: string } | null;
      city: { slug: string } | null;
      phone?: string | null;
      phoneLabel?: string | null;
      phone2?: string | null;
      phone2Label?: string | null;
      phone3?: string | null;
      phone3Label?: string | null;
      website?: string | null;
      instagramUrl?: string | null;
    } | null;
  } | null;
  eventCategory: { id?: string; nameRu: string; slug?: string } | null;
  organizer?: {
    name: string;
    unp: string | null;
  } | null;
  business?: {
    name: string;
    legalName: string | null;
    unp: string | null;
  } | null;
};

function discoveryIntentForActivity(): Intent {
  return "kuda";
}

function normalizePriceCurrencyText(text: string): string {
  return text
    .replace(/\bBYN\b/gi, BYN_SYMBOL)
    .replace(/\bBr\b/gi, BYN_SYMBOL)
    .replace(/руб\.?/gi, BYN_SYMBOL)
    .replace(/\s{2,}/g, " ")
    .trim();
}

function formatSimpleBynRange(text: string): string | null {
  if (/€|\$|£|₽/.test(text)) return null;

  const normalized = normalizePriceCurrencyText(text)
    .replaceAll(BYN_SYMBOL, "")
    .trim();
  const match = normalized.match(/^(от\s+)?(\d+(?:[.,]\d+)?)\s*[-–—]\s*(\d+(?:[.,]\d+)?)$/i);
  if (!match) return null;

  const from = Number(match[2]!.replace(",", "."));
  const to = Number(match[3]!.replace(",", "."));
  if (!Number.isFinite(from) || !Number.isFinite(to)) return null;

  const range = formatPriceRange(from, to);
  return match[1] ? `от ${range}` : range;
}

/** Если в `priceText` только число/фраза без валюты — дописываем единый символ валюты. */
function priceTextWithCurrencyIfNeeded(text: string): string {
  const lower = text.toLowerCase();
  if (
    lower.includes("бесплатно") ||
    lower.includes("уточняйте") ||
    lower === "по запросу" ||
    /€|\$|£|₽/.test(text)
  ) {
    return text;
  }

  const simpleRange = formatSimpleBynRange(text);
  if (simpleRange) return simpleRange;

  if (/\bbyn\b/i.test(text) || /\bbr\b/i.test(text) || /руб\.?/i.test(text) || text.includes(BYN_SYMBOL)) {
    return normalizePriceCurrencyText(text);
  }

  // Если это чистое число (напр. "15" или "15.50") — форматируем через formatPriceAmount,
  // чтобы получить "15,00" с фиксированными двумя знаками после запятой.
  const numStr = formatPriceAmount(text);
  if (numStr) return `${numStr} ${BYN_SYMBOL}`;
  return `${text} ${BYN_SYMBOL}`;
}

function priceLabel(
  activity: Pick<ActivityForEventPageInput, "priceText" | "priceFrom" | "currency" | "scheduleJson">,
): string {
  const pricingMode = getScheduleJsonString(activity, "pricingMode")?.trim().toLowerCase();
  const explicitFrom = pricingMode === "from";
  if (pricingMode === "on_request") return "По запросу";
  const t = activity.priceText?.trim();
  if (t?.toLowerCase() === "по запросу") return "По запросу";

  if (t) {
    const label = priceTextWithCurrencyIfNeeded(t);
    if (
      explicitFrom &&
      !/^от(?:\s|$)/i.test(label) &&
      !/бесплатно|уточняйте/i.test(label)
    ) {
      return `от ${label}`;
    }
    return label;
  }

  if (activity.priceFrom === 0) return "Бесплатно";
  if (activity.priceFrom != null) {
    if (explicitFrom) return formatPriceFrom(activity.priceFrom);
    if (pricingMode === "fixed") return formatPrice(activity.priceFrom);
    // Legacy records without pricingMode historically represented priceFrom as "от".
    return formatPriceFrom(activity.priceFrom);
  }

  return "Уточняйте цену";
}

function resolveActivityPhones(activity: ActivityForEventPageInput): NormalizedPhone[] {
  const ownPhones = getNormalizedPhones({
    phone: activity.phone,
    phoneLabel: activity.phoneLabel,
    phone2: activity.phone2,
    phone2Label: activity.phone2Label,
    phone3: activity.phone3,
    phone3Label: activity.phone3Label,
  });
  if (ownPhones.length > 0) return ownPhones;

  const fallbackPlace = activity.place ?? activity.venue?.place ?? null;
  return fallbackPlace ? getNormalizedPhones(fallbackPlace) : [];
}

function isHttpUrl(value: string): boolean {
  return /^https?:\/\//i.test(value.trim());
}

function getScheduleJsonRecord(
  activity: Pick<ActivityForEventPageInput, "scheduleJson">,
): Record<string, unknown> | null {
  const raw = activity.scheduleJson;
  if (!raw || typeof raw !== "object") return null;
  return raw as Record<string, unknown>;
}

function getScheduleJsonString(
  activity: Pick<ActivityForEventPageInput, "scheduleJson">,
  key: string,
): string | undefined {
  const value = getScheduleJsonRecord(activity)?.[key];
  return typeof value === "string" ? value : undefined;
}

/**
 * Phone-only prebooking must remain actionable even when the event/venue
 * Contacts section is empty. Prefer the explicitly configured prebook number
 * and preserve any other contact numbers without duplication.
 */
export function resolveEventActionPhones(activity: ActivityForEventPageInput): NormalizedPhone[] {
  const contacts = resolveActivityPhones(activity);
  if (
    getScheduleJsonString(activity, "participationMode") !== "prebook" ||
    getScheduleJsonString(activity, "prebookMethod") !== "phone"
  ) {
    return contacts;
  }

  const prebook = getNormalizedPhones({
    phone: getScheduleJsonString(activity, "prebookPhone"),
    phoneLabel: "Предварительная запись",
  });
  if (prebook.length === 0) return contacts;
  const preferred = prebook[0]!;
  return [preferred, ...contacts.filter((contact) => contact.href !== preferred.href)];
}

export function resolvePurchaseUrl(activity: Pick<ActivityForEventPageInput, "scheduleJson">): string | undefined {
  const participationMode = getScheduleJsonString(activity, "participationMode");
  if (participationMode === "external-link") {
    const ticketLink = normalizeSessionTicketUrl(getScheduleJsonString(activity, "ticketLink"));
    return ticketLink ? decorateStoredTicketLink(ticketLink) : undefined;
  }
  if (participationMode === "prebook") {
    const prebookMethod = getScheduleJsonString(activity, "prebookMethod");
    const prebookUrl = getScheduleJsonString(activity, "prebookUrl")?.trim() ?? "";
    if (prebookMethod === "link" && prebookUrl && isHttpUrl(prebookUrl)) {
      return prebookUrl;
    }
  }
  return undefined;
}

/** Данные окна записи + возрастное правило события (мягкое предупреждение, запись не блокируется). */
export function resolveSimpleBookingWithAgeRule(
  activityId: string,
  activity: ActivityForEventPageInput,
): EventPageData["cta"]["simpleBooking"] {
  const base = resolveSimpleBooking(activityId, activity);
  return base ? { ...base, ageRule: eventAgeRuleFromActivity(activity), seatMode: getEventSeatPolicy(activity.scheduleJson).mode } : base;
}

export function resolveSimpleBooking(
  activityId: string,
  activity: ActivityForEventPageInput,
): EventPageData["cta"]["simpleBooking"] {
  if (!activity.bookingEnabled || !activity.businessId) return undefined;
  const mode = getScheduleJsonRecord(activity)?.participationMode;
  if (activity.bookingMode === "REQUEST_ONLY") {
    let label: string | undefined;
    if (mode === "request") label = "Оставить заявку";
    else if (mode === "simple-booking") label = undefined;
    else if (mode === "prebook" && getScheduleJsonString(activity, "prebookMethod") === "internal") {
      label = "Предварительная запись";
    } else if (mode == null) {
      // Older enabled REQUEST_ONLY events have no participationMode; they still
      // have a valid server-side request path and must not lose their CTA.
      label = "Оставить заявку";
    } else {
      return undefined;
    }
    // A request always names a date (decision 2026-12-08): upcoming sessions,
    // or open days for an open-ended schedule. No date means no booking.
    const slots = requestOnlySlots(activity, new Date());
    if (slots.length === 0) return undefined;
    return label ? { activityId, label, slots } : { activityId, slots };
  }

  const configured = getEventBookingSchedule(activity.scheduleJson, activity.bookingMode);
  const legacyScheduledBooking =
    (mode == null || mode === "walk-in") && configured.size > 0;
  if (mode !== "time-slots" && mode !== "simple-booking" && !legacyScheduledBooking) {
    return undefined;
  }
  const now = new Date();
  if (activity.bookingMode === "USE_PUBLICATION_DATES") {
    const today = getLocalDateKey(now);
    const slots = [...configured.values()]
      .filter((slot) => !slot.startTime && slot.date >= today && slot.capacity !== 0)
      .map((slot) => ({ id: slot.date, isoDate: slot.date, startTime: "" }));
    return slots.length ? { activityId, slots, label: "Выбрать дату" } : undefined;
  }
  if (activity.bookingMode !== "USE_PUBLICATION_SLOTS") return undefined;
  const slots = activity.sessions.flatMap((session) => {
    if (session.startsAt <= now || session.withdrawnAt || session.isSaleOpen === false) return [];
    const isoDate = getLocalDateKey(session.startsAt);
    const startTime = formatHHMM(session.startsAt);
    const key = eventBookingSlotKey(isoDate, startTime);
    const slot = configured.get(key);
    if (!slot || slot.capacity === 0) return [];
    configured.delete(key);
    return [{ id: session.id, isoDate, startTime, endTime: slot.endTime }];
  });
  return slots.length ? { activityId, slots } : undefined;
}

function requestOnlySlots(activity: ActivityForEventPageInput, now: Date) {
  const upcoming = activity.sessions.filter((session) =>
    session.startsAt > now && !session.withdrawnAt && session.isSaleOpen !== false);
  if (upcoming.length > 0) {
    return upcoming.map((session) => ({
      id: session.id,
      isoDate: getLocalDateKey(session.startsAt),
      startTime: formatHHMM(session.startsAt),
    }));
  }
  if (!requestOnlyAllowsFreeDate(activity.scheduleMode, upcoming.length)) return [];
  return requestOnlyFreeDateKeys(getLocalDateKey(now)).map((isoDate) => ({ id: isoDate, isoDate, startTime: "" }));
}

function resolveEventCanonicalCta(
  activity: ActivityForEventPageInput,
  booking: EventPageData["cta"]["simpleBooking"],
) {
  const mode = getScheduleJsonString(activity, "participationMode");
  const wizardBooking = Boolean(booking) || mode === "request" || mode === "simple-booking" || mode === "time-slots" ||
    (mode === "prebook" && getScheduleJsonString(activity, "prebookMethod") === "internal");
  const canonicalMode = booking && (mode == null || mode === "walk-in")
    ? (booking.slots ? "time-slots" : "request")
    : mode;
  const primaryPhone = resolveActivityPhones(activity)[0]?.value;

  return resolveCanonicalCta({
    entityType: "EVENT",
    entity: {
      id: activity.id,
      participationMode: wizardBooking && !booking ? "walk-in" : canonicalMode,
      bookingEnabled: wizardBooking ? Boolean(booking) : activity.bookingEnabled ?? null,
      bookingMode: activity.bookingMode ?? null,
      ticketLink: activity.externalPurchaseClosed ? undefined : decorateStoredTicketLink(getScheduleJsonString(activity, "ticketLink")),
      prebookMethod: getScheduleJsonString(activity, "prebookMethod"),
      prebookPhone: getScheduleJsonString(activity, "prebookPhone") ?? primaryPhone,
      prebookUrl: activity.externalPurchaseClosed ? undefined : getScheduleJsonString(activity, "prebookUrl"),
      bookingPhone: primaryPhone,
    },
  });
}

function childAgeRange(activity: ActivityForEventPageInput): EventPageData["childAgeRange"] {
  if (activity.agePolicy === "ADULT_ONLY") return undefined;
  if (!activity.ageTags.some((tag) => /^\s*\d+\s*(\+|[-–]\s*\d+)/.test(tag))) return undefined;
  const { ageFrom, ageTo } = ageBoundsFromActivityFields({ ageTags: activity.ageTags, ageMinMonths: activity.ageMinMonths, ageMaxMonths: activity.ageMaxMonths });
  return { from: ageFrom, to: ageTo };
}

function factChipsFromActivity(activity: ActivityForEventPageInput): EventPageData["factChips"] {
  const chips: EventPageData["factChips"] = [];
  /** Офлайн — базовый сценарий, отдельный бэйдж не показываем. */
  if (activity.format !== "OFFLINE") {
    chips.push({
      id: "format",
      label: getActivityFormatLabel(activity.format),
    });
  }
  return chips;
}

function importantFactsFromActivity(activity: ActivityForEventPageInput): EventPageData["importantFacts"] {
  const rows: EventPageData["importantFacts"] = [];

  // 01 Дата
  const activityDateDisplay = getActivityDateDisplay(activity);
  if (activityDateDisplay) {
    rows.push({
      id: "date",
      label: "Дата",
      value: activityDateDisplay,
    });
  }

  // 02 Время начала
  if (activity.sessions.length > 0) {
    const uniqueTimes = [
      ...new Set(activity.sessions.map((s) => formatHHMM(s.startsAt))),
    ].sort((a, b) => a.localeCompare(b));
    rows.push({
      id: "time",
      label: "Время начала",
      value: uniqueTimes.join(", "),
    });
  }

  // 03 Возраст
  const ageBadge = activity.agePolicy === "ADULT_ONLY"
    ? "Только 18+"
    : formatAgeTagsCompact(activity.ageTags) ?? ageFromPlusBadgeFromAgeTags(activity.ageTags);
  if (ageBadge) {
    rows.push({
      id: "age",
      label: "Возраст",
      value: ageBadge,
    });
  }

  // 04 Формат
  rows.push({
    id: "format",
    label: "Формат",
    value: getActivityFormatDetailLabel(activity.format),
  });

  return rows;
}

function eventVenueCitySlug(activity: ActivityForEventPageInput): string {
  return (
    activity.place?.city?.slug ??
    activity.venue?.place?.city?.slug ??
    DEFAULT_CITY_HUB_PATH.replace(/^\//, "")
  );
}

function publicPlaceHref(
  citySlug: string,
  place: { id: string; slug: string | null },
): string {
  const seg = encodeURIComponent(place.slug ?? place.id);
  return `/${citySlug}/places/${seg}`;
}

function venueFromActivity(
  activity: ActivityForEventPageInput,
  listingCitySlug: string,
): EventPageData["venue"] | undefined {
  const fallbackCity = eventVenueCitySlug(activity);

  if (activity.venue) {
    if (activity.format === "ONLINE") return undefined;
    const v = activity.venue;
    if (v.kind === "PLACE" && v.place) {
      const cityForPlace = v.place.city?.slug ?? listingCitySlug ?? fallbackCity;
      const logoUrl =
        v.place.logoUrl ?? resolvePlaceLogoUrl(v.place.images, v.place.logoImageId);
      return {
        name: v.place.title,
        logoUrl,
        address: pickReadableAddress(v.place.customAddress, v.place.formattedAddr) ?? undefined,
        lat: v.place.lat ?? undefined,
        lng: v.place.lng ?? undefined,
        district: (v.place.districtManual ?? v.place.districtAuto)?.name ?? undefined,
        metro: (v.place.metroManual ?? v.place.metroAuto)?.name ?? undefined,
        placeHref: publicPlaceHref(cityForPlace, v.place),
      };
    }
    if (v.title || v.addressLine) {
      const linkedPlace = activity.place;
      const cityForPlace = linkedPlace?.city?.slug ?? listingCitySlug ?? fallbackCity;
      const logoUrl = linkedPlace
        ? linkedPlace.logoUrl ??
          resolvePlaceLogoUrl(linkedPlace.images, linkedPlace.logoImageId)
        : undefined;

      return {
        name: v.title ?? linkedPlace?.title ?? activity.title,
        logoUrl,
        address: pickReadableAddress(v.addressLine, linkedPlace?.customAddress, linkedPlace?.formattedAddr) ?? undefined,
        lat: linkedPlace?.lat ?? undefined,
        lng: linkedPlace?.lng ?? undefined,
        district: (linkedPlace?.districtManual ?? linkedPlace?.districtAuto)?.name ?? undefined,
        metro: (linkedPlace?.metroManual ?? linkedPlace?.metroAuto)?.name ?? undefined,
        placeHref: linkedPlace ? publicPlaceHref(cityForPlace, linkedPlace) : undefined,
        mapUrl:
          linkedPlace?.lat != null && linkedPlace?.lng != null
            ? `https://maps.google.com/?q=${linkedPlace.lat},${linkedPlace.lng}`
            : pickReadableAddress(v.addressLine)
              ? `https://maps.google.com/?q=${encodeURIComponent(v.addressLine!)}`
              : undefined,
      };
    }
  }
  if (activity.place) {
    if (activity.format === "ONLINE") return undefined;
    const cityForPlace = activity.place.city?.slug ?? listingCitySlug ?? fallbackCity;
    const logoUrl =
      activity.place.logoUrl ??
      resolvePlaceLogoUrl(activity.place.images, activity.place.logoImageId);
    return {
      name: activity.place.title,
      logoUrl,
      address: pickReadableAddress(activity.place.customAddress, activity.place.formattedAddr) ?? undefined,
      lat: activity.place.lat ?? undefined,
      lng: activity.place.lng ?? undefined,
      district: (activity.place.districtManual ?? activity.place.districtAuto)?.name ?? undefined,
      metro: (activity.place.metroManual ?? activity.place.metroAuto)?.name ?? undefined,
      placeHref: publicPlaceHref(cityForPlace, activity.place),
    };
  }
  return undefined;
}

function aboutFromActivity(activity: ActivityForEventPageInput): EventPageData["about"] {
  const raw = activity.description ?? "";
  const fullPlain = raw ? extractPlainTextFromHtml(raw) : "";
  const summary =
    fullPlain.length > 220 ? `${fullPlain.slice(0, 217)}…` : fullPlain || activity.shortDesc;
  
  return {
    summary,
    full: fullPlain.length > 220 ? fullPlain : undefined,
    // Safe HTML for public/owner preview (allowlist matches TipTap output)
    descriptionHtml: raw ? sanitizeRichContent(raw) : undefined,
  };
}

function bulletsFromText(text: string, maxLen: number): string[] {
  const t = text.trim();
  if (!t) return ["Проверьте расписание и детали перед визитом."];
  const line = t.length > maxLen ? `${t.slice(0, maxLen - 1)}…` : t;
  return [line, "Формат подходит для семейного досуга.", "Уточняйте детали у организатора при необходимости."];
}

/**
 * Maps a Prisma Activity (event) row to the public event page view model (owner preview / future public page).
 */
export function buildEventPageDataFromPrismaActivity(
  activity: ActivityForEventPageInput,
  options?: {
    citySlug?: string;
    previewBannerLabel?: string;
    hidePublicationStats?: boolean;
    ownerEditHref?: string;
    /** Pre-fetched Instagram Reels thumbnail URL (og:image from the Reel page). */
    reelsThumbnailUrl?: string;
    /** Same-category discovery candidates prepared by the route. */
    similar?: EventPageData["similar"];
  }
): EventPageData {
  const citySlug =
    options?.citySlug ??
    activity.place?.city?.slug ??
    activity.venue?.place?.city?.slug ??
    DEFAULT_CITY_HUB_PATH.replace(/^\//, "");

  const poster =
    resolveActivityCoverUrl({
      coverImageId: activity.coverImageId ?? null,
      coverImageUrl: activity.coverImageUrl,
      images: activity.images,
    }) ?? FALLBACK_POSTER;
  const posterImage = activity.images.find(
    (image) =>
      image.url === poster ||
      image.id === activity.coverImageId ||
      image.mediaAssetId === activity.coverImageId,
  );
  const posterWidth = activity.coverImage?.width ?? posterImage?.width;
  const posterHeight = activity.coverImage?.height ?? posterImage?.height;
  const hasPosterDimensions =
    typeof posterWidth === "number" && posterWidth > 0 &&
    typeof posterHeight === "number" && posterHeight > 0;

  // Same cutoff as the booking write path: once every session is before today, no new requests.
  const bookingCutoffMs = localWallClockToUtc(getLocalDateKey(), "00:00").getTime();
  const bookingClosedAsPast =
    activity.bookingClosedAsPast ??
    (activity.sessions.length > 0 && activity.sessions.every((s) => s.startsAt.getTime() < bookingCutoffMs));
  const simpleBooking = bookingClosedAsPast ? undefined : resolveSimpleBookingWithAgeRule(activity.id, activity);
  const usesExternalTickets = getScheduleJsonString(activity, "participationMode") === "external-link";
  const sessions: EventPageData["sessions"] = activity.sessions.filter((s) => !s.withdrawnAt).map((s) => {
    const purchaseUrl = usesExternalTickets && s.isSaleOpen !== false ? normalizeSessionTicketUrl(s.buyUrl) : undefined;
    return {
      id: s.id,
      startsAt: s.startsAt.toISOString(),
      ...(normalizeSessionTitle(s.title) ? { title: normalizeSessionTitle(s.title)! } : {}),
      ...(purchaseUrl ? { purchaseUrl: decorateStoredTicketLink(purchaseUrl) } : {}),
      ...(usesExternalTickets && s.isSaleOpen === false ? { purchaseClosed: true } : {}),
    };
  });

  const plainDesc = activity.description
    ? extractPlainTextFromHtml(activity.description)
    : "";

  const now = new Date();
  const isPastEvent =
    sessions.length > 0 && sessions.every((s) => new Date(s.startsAt) < now);

  const organizerSnapshotRaw = getScheduleJsonRecord(activity)?.organizer;
  const organizerSnapshot =
    organizerSnapshotRaw && typeof organizerSnapshotRaw === "object"
      ? (organizerSnapshotRaw as Record<string, unknown>)
      : null;
  const organizerName =
    activity.organizer?.name?.trim() ||
    (typeof organizerSnapshot?.name === "string" ? organizerSnapshot.name.trim() : "") ||
    activity.business?.legalName?.trim() ||
    activity.business?.name?.trim() ||
    "";
  const organizerUnp =
    activity.organizer?.unp?.trim() ||
    (typeof organizerSnapshot?.unp === "string" ? organizerSnapshot.unp.trim() : "") ||
    activity.business?.unp?.trim() ||
    "";

  const data: EventPageData = {
    id: activity.id,
    slug: activity.slug ?? null,
    citySlug,
    isPastEvent,
    discoveryIntent: discoveryIntentForActivity(),
    ageFromBadge: activity.agePolicy === "ADULT_ONLY" ? "18+" : formatAgeTagsCompact(activity.ageTags) ?? ageFromPlusBadgeFromAgeTags(activity.ageTags),
    childAgeRange: childAgeRange(activity),
    categoryLabel: activity.eventCategory?.nameRu,
    categorySlug: activity.eventCategory?.slug,
    title: activity.title,
    subtitle: activity.shortDesc,
    factChips: factChipsFromActivity(activity),
    importantFacts: importantFactsFromActivity(activity),
    media: {
      posterUrl: poster,
      posterAlt: activity.title,
      posterWidth: hasPosterDimensions ? posterWidth : 1200,
      posterHeight: hasPosterDimensions ? posterHeight : 630,
    },
    sessions,
    venue: venueFromActivity(activity, citySlug),
    whyGo: bulletsFromText(plainDesc || activity.shortDesc, 160),
    goodFit: [
      `Если вы ищете событие с указанным возрастом: ${activity.ageTags.join(", ") || "см. описание"}.`,
      "Если хотите заранее спланировать визит.",
      "Если вам важны понятные условия участия.",
    ],
    about: aboutFromActivity(activity),
    planDayLinks: {},
    organizer: organizerName
      ? {
          name: organizerName,
          ...(organizerUnp ? { unp: organizerUnp } : {}),
        }
      : undefined,
    similar: options?.similar ?? [],
    breadcrumbs: [
      { label: "Главная", href: `/${citySlug}` },
      { label: "События", href: `/${citySlug}/kuda` },
      { label: activity.title, href: "#" },
    ],
    priceLabel: priceLabel(activity),
    durationMinutes: durationMinutes(activity),
    priceFromAmount: !activity.priceText?.trim() && activity.priceFrom ? activity.priceFrom : undefined,
    priceDetails:
      activity.priceDetails?.trim() ||
      getScheduleJsonString(activity, "priceDetails")?.trim() ||
      undefined,
    faqItems: normalizeFaqItems(activity.faqItems),
    cta: {
      planLabel: "В план",
      // Pre-registration on the organiser's site is «Записаться», like on the card.
      buyLabel: getScheduleJsonString(activity, "participationMode") === "prebook"
        ? "Записаться"
        : activity.format === "ONLINE" ? "Участвовать онлайн" : "Купить билет",
      saveLabel: "В идеи",
      purchaseUrl: activity.externalPurchaseClosed ? undefined : resolvePurchaseUrl(activity),
      simpleBooking,
      phones: resolveEventActionPhones(activity),
    },
    resolvedCta: resolveEventCanonicalCta(activity, simpleBooking),
    reelsUrl: resolveReelsUrl(activity),
    galleryItems: buildGalleryItems(activity, poster, options?.reelsThumbnailUrl),
    ownerEditHref: options?.ownerEditHref,
    previewBannerLabel: options?.previewBannerLabel,
    hidePublicationStats: options?.hidePublicationStats ?? true,
  };

  return data;
}

function durationMinutes(activity: Pick<ActivityForEventPageInput, "scheduleJson">): number | undefined {
  const value = Number(getScheduleJsonRecord(activity)?.durationMinutes);
  return Number.isInteger(value) && value > 0 ? value : undefined;
}

function resolveReelsUrl(activity: Pick<ActivityForEventPageInput, "scheduleJson">): string | undefined {
  const url = getScheduleJsonString(activity, "reelsUrl")?.trim() ?? "";
  return parseVideoUrl(url)?.url;
}

/**
 * Builds the gallery strip items shown under the cover image:
 * [extra photos (excl. cover), supported video?]
 */
export function buildGalleryItems(
  activity: ActivityForEventPageInput,
  resolvedPosterUrl: string,
  reelsThumbnailUrl?: string,
): MediaGalleryItem[] | undefined {
  const video = parseVideoUrl(getScheduleJsonString(activity, "reelsUrl"));

  // Extra gallery images = all images except the one used as cover
  const rawImages = activity.images ?? [];
  const coverId = activity.coverImageId?.trim();

  const extraImages = rawImages.filter((img) => {
    if (!img.url?.trim()) return false;
    if (coverId) {
      if (img.id === coverId || (img as { mediaAssetId?: string | null }).mediaAssetId === coverId) {
        return false;
      }
    }
    // Also exclude by resolved URL match (covers legacy coverImageUrl path)
    if (img.url === resolvedPosterUrl) return false;
    return true;
  });

  const items: MediaGalleryItem[] = [];

  for (const img of extraImages) {
    items.push({
      type: "image",
      id: img.id,
      src: img.url,
      alt: activity.title,
    });
  }

  if (video) {
    items.push({
      type: video.type,
      id: `${video.type}-video`,
      url: video.url,
      embedId: video.embedId,
      posterSrc: video.type === "youtube"
        ? `https://img.youtube.com/vi/${video.embedId}/hqdefault.jpg`
        : reelsThumbnailUrl ?? null,
      title: video.type === "youtube" ? "Видео о событии" : `${video.label} о событии`,
    });
  }

  return items.length > 0 ? items : undefined;
}
