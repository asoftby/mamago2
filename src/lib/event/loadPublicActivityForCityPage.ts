import { ActivityType, ContentStatus } from "@prisma/client";
import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { findCityBySlug } from "@/server/geo/findCityBySlug";
import { getActivityNotExpiredForPublicWhere, getPublicActivityDetailWhere } from "@/server/public/publicContentVisibility";
import { getLocalDateKey, localWallClockToUtc } from "@/lib/date/localDateKey";
import { resolvePurchaseUrl, type ActivityForEventPageInput } from "@/lib/event/buildEventPageDataFromPrisma";
import { resolveActivityCoverUrl } from "@/lib/event/resolveActivityCoverUrl";
import { enrichPlaceWithResolvedLogo } from "@/lib/place/resolvePlaceLogoUrlFromDb";

/**
 * Публичная карточка события по `/{city}/events/{slug|id}`.
 * Город контекста не ограничивает доступ к опубликованной карточке.
 * Поддерживает:
 * - current slug
 * - old slug history (for redirect)
 * - legacy id (for redirect)
 */
export async function loadPublicActivityForCityPage(
  citySlug: string,
  slugOrId: string,
): Promise<
  | (ActivityForEventPageInput & {
      cityId: string;
      status: ContentStatus;
      scheduleMode: import("@prisma/client").ScheduleMode;
      slug: string | null;
      seoTitle: string | null;
      seoDescription: string | null;
      seoH1: string | null;
      seoCanonicalUrl: string | null;
      seoOgTitle: string | null;
      seoOgDescription: string | null;
      seoOgImage: string | null;
      seoRobots: string | null;
      seoJsonLdOverride: unknown | null;
      faqItems: unknown | null;
      priceItems: unknown | null;
      priceMode: import("@prisma/client").PublicationPriceMode;
      priceTo: number | null;
      ownerUserId: string;
      schemaStartDate: Date | null;
      _redirectToSlug?: string;
    })
  | null
> {
  const city = await findCityBySlug(citySlug);
  if (!city) return null;

  const now = new Date();

  // Prefer the requested city's current slug (or historical slug). Slugs are
  // only unique per city, so a global findFirst could show a different event.
  const cityMatch = { OR: [
    { cityId: city.id },
    { place: { cityId: city.id } },
    { venue: { cityId: city.id } },
  ] } satisfies Prisma.ActivityWhereInput;
  const scopedCurrent = await prisma.activity.findFirst({
    where: { slug: slugOrId, ...cityMatch },
    select: { id: true },
  });
  const scopedHistory = scopedCurrent ? null : await prisma.activitySlugHistory.findFirst({
    where: { slug: slugOrId, cityId: city.id },
    select: { activityId: true },
  });

  let resolvedId = scopedCurrent?.id ?? scopedHistory?.activityId ?? slugOrId;
  if (!scopedCurrent && !scopedHistory) {
    // Cross-city fallback is safe only if this slug identifies one event.
    // An ambiguous slug must never expose an arbitrary city's publication.
    const [current, history] = await Promise.all([
      prisma.activity.findMany({ where: { slug: slugOrId }, select: { id: true }, take: 2 }),
      prisma.activitySlugHistory.findMany({ where: { slug: slugOrId }, select: { activityId: true }, take: 2 }),
    ]);
    const ids = new Set([...current.map((item) => item.id), ...history.map((item) => item.activityId)]);
    if (ids.size === 1) resolvedId = [...ids][0]!;
    else if (ids.size > 1) return null;
  }

  const pub = getPublicActivityDetailWhere();
  const pubParts = (pub.AND ?? []) as Prisma.ActivityWhereInput[];

  const where: Prisma.ActivityWhereInput = {
    AND: [
      { id: resolvedId },
      { type: ActivityType.EVENT },
      ...pubParts,
    ],
  };

  const activity = await prisma.activity.findFirst({
    where,
    include: {
      images: {
        orderBy: { sortOrder: "asc" },
        select: { id: true, url: true, mediaAssetId: true, width: true, height: true },
      },
      coverImage: { select: { width: true, height: true } },
      sessions: {
        where: { startsAt: { gte: now }, withdrawnAt: null },
        orderBy: { startsAt: "asc" },
      },
      // SEO fields are scalar fields on Activity, included automatically.
      place: {
        select: {
          id: true,
          slug: true,
          title: true,
          formattedAddr: true,
          customAddress: true,
          shortAddress: true,
          lat: true,
          lng: true,
          logoImageId: true,
          phone: true,
          phoneLabel: true,
          phone2: true,
          phone2Label: true,
          phone3: true,
          phone3Label: true,
          images: { select: { id: true, url: true, kind: true }, orderBy: { sortOrder: "asc" } },
          districtManual: { select: { name: true } },
          districtAuto: { select: { name: true } },
          metroManual: { select: { name: true } },
          metroAuto: { select: { name: true } },
          city: { select: { slug: true } },
        },
      },
      venue: {
        include: {
          place: {
            select: {
              id: true,
              slug: true,
              title: true,
              formattedAddr: true,
              customAddress: true,
              shortAddress: true,
              lat: true,
              lng: true,
              logoImageId: true,
              phone: true,
              phoneLabel: true,
              phone2: true,
              phone2Label: true,
              phone3: true,
              phone3Label: true,
              images: { select: { id: true, url: true, kind: true }, orderBy: { sortOrder: "asc" } },
              districtManual: { select: { name: true } },
              districtAuto: { select: { name: true } },
              metroManual: { select: { name: true } },
              metroAuto: { select: { name: true } },
              city: { select: { slug: true } },
            },
          },
        },
      },
      eventCategory: { select: { id: true, nameRu: true, slug: true } },
      organizer: { select: { name: true, unp: true } },
      business: { select: { name: true, legalName: true, unp: true } },
    },
  });

  if (!activity) return null;

  const schemaStartDate =
    activity.sessions[0]?.startsAt ??
    (
      await prisma.activitySession.findFirst({
        where: {
          activityId: activity.id,
          startsAt: { lt: now },
          withdrawnAt: null,
        },
        orderBy: { startsAt: "desc" },
        select: { startsAt: true },
      })
    )?.startsAt ??
    null;

  // The public relation only contains future sessions. Reuse the booking API's
  // expiry predicate when this array is empty, without loading historical sessions.
  const checkWithdrawnPurchase = activity.sessions.length === 0 &&
    (activity.scheduleMode === "ONE_TIME" || activity.scheduleMode === "MULTI_DATE") &&
    Boolean(resolvePurchaseUrl(activity));
  const [place, venuePlace, venueCity, bookable, withdrawnPurchaseSession] = await Promise.all([
    enrichPlaceWithResolvedLogo(activity.place),
    enrichPlaceWithResolvedLogo(activity.venue?.place ?? null),
    activity.venue?.cityId
      ? prisma.city.findUnique({
          where: { id: activity.venue.cityId },
          select: { slug: true },
        })
      : Promise.resolve(null),
    activity.bookingEnabled && activity.sessions.length === 0
      ? prisma.activity.findFirst({
          where: { id: activity.id, OR: [
            getActivityNotExpiredForPublicWhere(localWallClockToUtc(getLocalDateKey(now), "00:00")),
            { sessions: { none: {} } },
          ] },
          select: { id: true },
        })
      : Promise.resolve({ id: activity.id }),
    checkWithdrawnPurchase
      ? prisma.activitySession.findFirst({
          where: { activityId: activity.id, withdrawnAt: { not: null } },
          select: { id: true },
        })
      : null,
  ]);

  const redirectToSlug =
    activity.slug && slugOrId !== activity.slug ? activity.slug : undefined;

  return {
    cityId: city.id,
    id: activity.id,
    status: activity.status,
    slug: activity.slug,
    seoTitle: activity.seoTitle,
    seoDescription: activity.seoDescription,
    seoH1: activity.seoH1,
    seoCanonicalUrl: activity.seoCanonicalUrl,
    seoOgTitle: activity.seoOgTitle,
    seoOgDescription: activity.seoOgDescription,
    seoOgImage: activity.seoOgImage,
    seoRobots: activity.seoRobots,
    seoJsonLdOverride: (activity.seoJsonLdOverride as unknown) ?? null,
    title: activity.title,
    shortDesc: activity.shortDesc,
    description: activity.description,
    format: activity.format,
    ageTags: activity.ageTags,
    agePolicy: activity.agePolicy,
    ageMinMonths: activity.ageMinMonths,
    ageMaxMonths: activity.ageMaxMonths,
    priceText: activity.priceText,
    priceFrom: activity.priceFrom,
    priceTo: activity.priceTo,
    priceMode: activity.priceMode,
    currency: activity.currency,
    priceDetails: activity.priceDetails,
    priceItems: (activity.priceItems as unknown) ?? null,
    faqItems: (activity.faqItems as unknown) ?? null,
    scheduleJson: activity.scheduleJson,
    scheduleMode: activity.scheduleMode,
    businessId: activity.businessId,
    bookingEnabled: activity.bookingEnabled,
    bookingMode: activity.bookingMode,
    bookingClosedAsPast: !bookable,
    externalPurchaseClosed: Boolean(withdrawnPurchaseSession),
    coverImageId: activity.coverImageId,
    coverImage: activity.coverImage,
    coverImageUrl: resolveActivityCoverUrl({
      coverImageId: activity.coverImageId,
      coverImageUrl: activity.coverImageUrl,
      images: activity.images.map((img) => ({
        id: img.id,
        url: img.url,
        mediaAssetId: img.mediaAssetId,
        width: img.width,
        height: img.height,
      })),
    }),
    images: activity.images.map((img) => ({
      id: img.id,
      url: img.url,
      mediaAssetId: img.mediaAssetId,
      width: img.width,
      height: img.height,
    })),
    sessions: activity.sessions.map((s) => ({
      id: s.id,
      startsAt: s.startsAt,
      isSaleOpen: s.isSaleOpen,
      title: s.title,
      buyUrl: s.buyUrl,
    })),
    schemaStartDate,
    place: place
      ? {
          id: place.id,
          slug: place.slug,
          title: place.title,
          formattedAddr: place.formattedAddr,
          customAddress: place.customAddress,
          shortAddress: place.shortAddress,
          lat: place.lat,
          lng: place.lng,
          logoImageId: place.logoImageId,
          logoUrl: place.logoUrl,
          images: place.images,
          districtManual: place.districtManual,
          districtAuto: place.districtAuto,
          metroManual: place.metroManual,
          metroAuto: place.metroAuto,
          city: place.city,
        }
      : null,
    venue: activity.venue
      ? {
          kind: activity.venue.kind,
          title: activity.venue.title,
          addressLine: activity.venue.addressLine,
          city: venueCity,
          place: venuePlace
            ? {
                id: venuePlace.id,
                slug: venuePlace.slug,
                title: venuePlace.title,
                formattedAddr: venuePlace.formattedAddr,
                customAddress: venuePlace.customAddress,
                shortAddress: venuePlace.shortAddress,
                lat: venuePlace.lat,
                lng: venuePlace.lng,
                logoImageId: venuePlace.logoImageId,
                logoUrl: venuePlace.logoUrl,
                images: venuePlace.images,
                districtManual: venuePlace.districtManual,
                districtAuto: venuePlace.districtAuto,
                metroManual: venuePlace.metroManual,
                metroAuto: venuePlace.metroAuto,
                city: venuePlace.city,
              }
            : null,
        }
      : null,
    eventCategory: activity.eventCategory,
    organizer: activity.organizer,
    business: activity.business,
    ownerUserId: activity.ownerUserId,
    ...(redirectToSlug ? { _redirectToSlug: redirectToSlug } : {}),
  };
}
