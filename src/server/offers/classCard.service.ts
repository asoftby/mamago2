import "server-only";
import prisma from "@/lib/prisma";
import { readClassGroupProfiles, readClassTeachers } from "@/lib/offers/offerClassContent";
import { CLASS_SECTIONS } from "@/lib/offers/classCatalog";
import { asLessonFormat, buildClassCard, type ClassCard, type ClassCardAction } from "@/lib/offers/classCard";
import { classDetails } from "@/lib/offers/offer-types/details-schemas";
import { parseClassDurationMinutes } from "@/lib/offers/offerClassSchedule";
import { offerOwnerBusinessId } from "@/lib/offers/offerOwner";
import { getLocalDateKey } from "@/lib/date/localDateKey";
import { formatHHMM } from "@/lib/formatters/date";
import { formatPublicCardPrice } from "@/domain/pricing/publicCardPrice";
import { upcomingClassSlots } from "@/lib/offers/classUpcoming";
import { pickReadableAddress } from "@/lib/place/placeAddressLabel";
import { stripHtml } from "@/lib/offer/offerPageData";
import { loadPublicReviews } from "@/server/services/feedback/publicEventReviews.service";
import { getPublicPublishedOfferWhere } from "@/server/public/publicContentVisibility";

const MAX_DATES = 6;

const classCardSelect = {
  id: true, productType: true, title: true, description: true, coverImage: true, details: true,
  classChipSlugs: true, classFormat: true, classOnlinePlatform: true, classLanguages: true, classDirections: true,
  classAgeGroups: true, classGroupProfiles: true, classTeachers: true,
  priceMode: true, priceFrom: true, priceTo: true, currency: true,
  bookingEnabled: true, bookingMode: true, ownerBusinessId: true,
  offerBooking: { select: { externalUrl: true, durationMin: true, exceptions: { select: { date: true } } } },
  place: { select: { title: true, customAddress: true, formattedAddr: true, ownerBusinessId: true } },
  classGroups: {
    where: { active: true },
    orderBy: { position: "asc" as const },
    select: {
      id: true, title: true,
      rules: { select: { weekday: true, startMinutes: true, endMinutes: true, validFrom: true, validTo: true, capacity: true } },
      tariffs: {
        where: { active: true },
        orderBy: { position: "asc" as const },
        select: { id: true, kind: true, title: true, price: true, periodDays: true, visitsCount: true },
      },
    },
  },
} as const;

const clock = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
const dateKey = (value: Date | null) => value?.toISOString().slice(0, 10) ?? null;

export function resolveClassCardAction(offer: {
  bookingEnabled: boolean; bookingMode: string | null; externalUrl: string | null; hasBusiness: boolean;
}): ClassCardAction {
  if (offer.bookingMode === "NONE") return "NONE";
  if (offer.bookingMode === "EXTERNAL") return offer.externalUrl ? "EXTERNAL" : "NONE";
  // Способ записи не выбран, но есть кому ответить: обычная заявка со статусом.
  if (offer.hasBusiness && offer.bookingMode === null) return "REQUEST";
  if (offer.bookingEnabled && offer.hasBusiness) {
    if (offer.bookingMode === "REQUEST_ONLY") return "REQUEST";
    if (offer.bookingMode === "USE_PUBLICATION_DATES" || offer.bookingMode === "USE_PUBLICATION_SLOTS") return "SLOTS";
  }
  // Онлайн-запись выключена: решает страница предложения.
  return "PAGE";
}

/** Данные карточки: предложение одним запросом и сводка отзывов по ключу; `null` — предложение не опубликовано или это не занятие. */
export async function loadClassCard(offerId: string, now = new Date()): Promise<ClassCard | null> {
  const offer = await prisma.offer.findFirst({
    where: {
      id: offerId,
      ...getPublicPublishedOfferWhere(),
      productType: { in: ["REGULAR_ACTIVITY", "ONE_TIME_ACTIVITY"] },
    },
    select: {
      ...classCardSelect,
      _count: { select: { sessions: true } },
      sessions: {
        where: { startAt: { gt: now }, isCancelled: false },
        orderBy: { startAt: "asc" }, take: MAX_DATES, select: { startAt: true },
      },
    },
  });
  if (!offer) return null;

  const profiles = new Map(readClassGroupProfiles(offer.classGroupProfiles).map((profile) => [profile.id, profile]));
  const parsedDetails = classDetails.partial().safeParse(offer.details ?? {});
  const details = parsedDetails.success ? parsedDetails.data : {};
  const single = offer.productType === "ONE_TIME_ACTIVITY";
  const externalUrl = offer.offerBooking?.externalUrl?.trim() || null;

  const closedDates = new Set((offer.offerBooking?.exceptions ?? []).map((item) => dateKey(item.date)!));

  const { count, average, reviews } = await loadPublicReviews("OFFER", offer.id);

  const card = buildClassCard({
    id: offer.id,
    productType: offer.productType,
    title: offer.title,
    imageUrl: offer.coverImage,
    sectionLabel: details.ownSection?.trim()
      || CLASS_SECTIONS.find((section) => offer.classChipSlugs.includes(section.slug))?.label || "Занятие",
    place: offer.place ? {
      name: offer.place.title,
      address: pickReadableAddress(offer.place.customAddress, offer.place.formattedAddr) ?? "",
    } : null,
    description: stripHtml(offer.description).slice(0, 600),
    format: asLessonFormat(offer.classFormat),
    onlinePlatform: offer.classOnlinePlatform,
    languages: offer.classLanguages,
    directions: offer.classDirections,
    ageGroups: offer.classAgeGroups,
    groups: single ? [] : offer.classGroups.map((group) => {
      const rules = [...group.rules].sort((a, b) => a.weekday - b.weekday || a.startMinutes - b.startMinutes);
      const first = rules[0];
      return {
        id: group.id,
        title: group.title,
        ageGroups: profiles.get(group.id)?.ageGroups ?? [],
        format: profiles.get(group.id)?.format ?? null,
        days: rules.map((rule) => rule.weekday),
        time: [...new Set(rules.map((rule) => clock(rule.startMinutes)))].join(", "),
        durationMin: first ? first.endMinutes - first.startMinutes : parseClassDurationMinutes(details.duration),
        capacity: first?.capacity ?? null,
        period: first && (first.validFrom || first.validTo) ? { from: dateKey(first.validFrom), to: dateKey(first.validTo) } : null,
        tariffs: group.tariffs,
        upcoming: upcomingClassSlots(rules, closedDates, now),
      };
    }),
    dates: offer.sessions.map(({ startAt }) =>
      `${getLocalDateKey(startAt).split("-").reverse().join(".")} в ${formatHHMM(startAt)}`),
    hasPublishedSchedule: single && offer._count.sessions > 0,
    upcoming: single ? offer.sessions.map(({ startAt }) => ({ date: getLocalDateKey(startAt), time: formatHHMM(startAt) })) : [],
    singlePrice: formatPublicCardPrice({
      priceMode: offer.priceMode, priceFrom: offer.priceFrom, priceTo: offer.priceTo, currency: offer.currency,
    }) ?? "",
    teachers: readClassTeachers(offer.classTeachers),
    whatToBring: details.whatToBring ?? "",
    parentPresence: details.parentPresence ?? null,
    features: details.features ?? [],
    action: resolveClassCardAction({
      bookingEnabled: offer.bookingEnabled, bookingMode: offer.bookingMode, externalUrl,
      hasBusiness: Boolean(offerOwnerBusinessId(offer)),
    }),
    externalUrl: offer.bookingMode === "EXTERNAL" ? externalUrl : null,
  });
  return reviews.length > 0 ? { ...card, reviews: { count, average, items: reviews } } : card;
}
