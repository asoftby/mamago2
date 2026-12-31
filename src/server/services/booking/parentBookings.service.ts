/**
 * Parent Bookings Service
 *
 * Загружает заявки пользователя для страницы /me/bookings.
 * Consumer-facing — не содержит бизнес-данных (телефон, email клиента).
 */

import { offerPublicCitySlug } from "@/lib/offers/offerPublicCity";
import { loadBookingReviewStates, type OwnOfferReview } from "@/server/services/feedback/offerReviewAccess";
import { sessionReplyId } from "../events/eventSessionConsent.service";
import prisma from "@/lib/prisma";
import { BookingStatus, Prisma } from "@prisma/client";
import { buildBookingDisplay } from "./booking.formatters";
import type { BookingDisplay } from "./booking.types";
import { publicActivityPath } from "@/lib/business/eventPublicLink";
import { getOfferPublicPath } from "@/lib/offers/offerPublicUrl";
import { getPlacePublicUrl } from "@/lib/placePublicUrl";
import { resolveInstagramProfileHref } from "@/lib/instagram/extractUsername";
import { resolvePendingCampContacts } from "./pendingCampContacts";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface ParentBookingItem {
  sessionChange?: { operationId: string; replacement: string | null; declined: boolean };
  id: string;
  requestNumber: number;
  status: BookingStatus;
  createdAt: string;
  display: BookingDisplay;

  // Cover image (from offer/activity/place)
  coverImageUrl: string | null;

  // Publication refs for CTA links
  offerId: string | null;
  activityId: string | null;
  placeId: string | null;
  offer: { id: string; title: string; slug: string | null } | null;
  activity: { id: string; title: string; slug: string | null } | null;
  place: { id: string; title: string; slug: string | null } | null;

  // Business info
  businessName: string | null;
  publicHref: string | null;
  organizerName: string | null;
  organizerPhone: string | null;
  organizerWebsite: string | null;
  organizerInstagramUrl: string | null;
  organizerTelegramUrl: string | null;
  organizerMessageUrl: string | null;
  /** Остальные соцсети из предложения (TikTok, YouTube, другое) — по тем же правилам, что и контакты. */
  socialLinks?: Array<{ label: string; url: string }>;
  /** Название площадки, если оно есть у предложения или события. */
  placeName?: string | null;
  address: string | null;
  mapUrl: string | null;

  // Camp shift
  campShiftId: string | null;
  campShiftTitle: string | null;
  campShiftDateFrom: string | null;
  campShiftDateTo: string | null;

  // Price chosen at reservation time; never recompute old bookings from today's offer.
  bookingPrice: {
    status: "FIXED" | "QUOTE_REQUIRED";
    currency: "BYN";
    totalByn: string | null;
    options: Array<{ title: string; amountByn: string }>;
  } | null;

  // Child info
  childName: string | null;
  childAge: number | null;

  // Date/time
  requestedDate: string | null;
  requestedTime: string | null;
  /**
   * Event date for requests that carry no date of their own (request-only events): the selected
   * session, else the event's first session after the request, else its last one. Null when the
   * event has no sessions at all.
   */
  eventDate: string | null;

  // Feedback
  hasFeedback: boolean;
  feedbackRating: number | null;
  feedbackComment: string | null;
  /** Публичный отзыв о предложении: есть только у подтверждённой заявки, `status: null` — ещё не написан. */
  offerReview?: OwnOfferReview;

  // Timestamps for sorting
  completedAt: string | null;
  rejectedAt: string | null;

  /** Direct thread linked to this booking (viewer's own), no message text. */
  directThreadId: string | null;
  /** Platform policy allows opening Direct for this publication type. */
  directAvailable: boolean;
  directPublicationType: "OFFER" | "EVENT" | "PLACE" | null;
}

type ContactSocialLink = {
  network?: string;
  url?: string;
};

export interface ParentBookingsResult {
  active: ParentBookingItem[];    // NEW + CONFIRMED
  completed: ParentBookingItem[]; // COMPLETED
  cancelled: ParentBookingItem[]; // REJECTED + CANCELLED
}

// ─── Query ────────────────────────────────────────────────────────────────────

export const PARENT_BOOKING_SELECT = {
  businessId: true,
  id: true,
  requestNumber: true,
  status: true,
  createdAt: true,
  completedAt: true,
  rejectedAt: true,

  offerId: true,
  activityId: true,
  placeId: true,
  activity: {
    select: {
      id: true,
      title: true,
      slug: true,
      coverImageUrl: true,
      bookingPhone: true,
      organizer: { select: { name: true, phone: true, website: true, instagram: true } },
      place: {
        select: {
          title: true,
          formattedAddr: true,
          shortAddress: true,
          lat: true,
          lng: true,
          googleMapsUri: true,
          phone: true,
          website: true,
          instagramUrl: true,
          instagramHandle: true,
          city: { select: { slug: true } },
        },
      },
    },
  },
  place: {
    select: {
      id: true,
      title: true,
      slug: true,
      status: true,
      formattedAddr: true,
      shortAddress: true,
      lat: true,
      lng: true,
      googleMapsUri: true,
      bookingPhone: true,
      phone: true,
      website: true,
      instagramUrl: true,
      instagramHandle: true,
      images: {
        select: { url: true },
        orderBy: { sortOrder: "asc" },
        take: 1,
      },
    },
  },
  offer: {
    select: {
      id: true,
      title: true,
      slug: true,
      kind: true,
      campProgramType: true,
      productType: true,
      classFormat: true,
      coverImage: true,
      bookingPhone: true,
      contactPhone: true,
      contactSource: true,
      contactWebsite: true,
      contactSocialLinks: true,
      place: {
        select: {
          title: true,
          formattedAddr: true,
          shortAddress: true,
          lat: true,
          lng: true,
          googleMapsUri: true,
          phone: true,
          website: true,
          instagramUrl: true,
          instagramHandle: true,
          city: { select: { slug: true } },
        },
      },
    },
  },

  campShiftId: true,
  campShiftTitle: true,
  campShiftDateFrom: true,
  campShiftDateTo: true,
  bookingPriceSnapshot: true,
  bookingTotalByn: true,

  childName: true,
  childAge: true,

  requestedDate: true,
  requestedTime: true,
  session: { select: { id: true, startsAt: true, withdrawnAt: true } },
  startsAt: true,

  business: { select: { name: true, phone: true } },
  feedback: { select: { rating: true, comment: true } },
} as const;

/** Exclude resource IDs and internal booking metadata from the parent's price view. */
function toParentPrice(snapshot: Prisma.JsonValue | null, totalByn: Prisma.Decimal | null):
  ParentBookingItem["bookingPrice"] {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) return null;
  const data = snapshot as Record<string, unknown>;
  if (data.status !== "FIXED" && data.status !== "QUOTE_REQUIRED") return null;
  const extras = Array.isArray(data.options) ? data.options : [];
  return {
    status: data.status, currency: "BYN",
    totalByn: totalByn?.toString() ?? null,
    options: extras.flatMap((value): Array<{ title: string; amountByn: string }> => {
      if (!value || typeof value !== "object" || Array.isArray(value)) return [];
      const opt = value as Record<string, unknown>;
      return typeof opt.title === "string" && typeof opt.amountByn === "string"
        ? [{ title: opt.title, amountByn: opt.amountByn }] : [];
    }),
  };
}

export function mapParentBookingRow(raw: {
  id: string;
  requestNumber: number;
  status: BookingStatus;
  createdAt: Date;
  completedAt: Date | null;
  rejectedAt: Date | null;
  offerId: string | null;
  activityId: string | null;
  placeId: string | null;
  offer:
    | {
        id: string;
        title: string;
        slug: string | null;
        kind: string;
        campProgramType: string | null;
    productType: string | null;
    classFormat: string | null;
        coverImage: string | null;
        bookingPhone: string | null;
        contactPhone: string | null;
        contactSource: string | null;
        contactWebsite: string | null;
        contactSocialLinks: unknown;
        place: {
          title: string;
          formattedAddr: string | null;
          shortAddress: string | null;
          lat: number | null;
          lng: number | null;
          googleMapsUri: string | null;
          phone: string | null;
          website: string | null;
          instagramUrl: string | null;
          instagramHandle: string | null;
          city: { slug: string } | null;
        } | null;
      }
    | null;
  activity:
    | {
        id: string;
        title: string;
        slug: string | null;
        coverImageUrl: string | null;
        bookingPhone: string | null;
        organizer: {
          name: string;
          phone: string | null;
          website: string | null;
          instagram: string | null;
        } | null;
        place: {
          title?: string | null;
          formattedAddr: string | null;
          shortAddress: string | null;
          lat: number | null;
          lng: number | null;
          googleMapsUri: string | null;
          phone: string | null;
          website: string | null;
          instagramUrl: string | null;
          instagramHandle: string | null;
          city: { slug: string } | null;
        } | null;
      }
    | null;
  place:
    | {
        id: string;
        title: string;
        slug: string | null;
        status: string;
        formattedAddr: string | null;
        shortAddress: string | null;
        lat: number | null;
        lng: number | null;
        googleMapsUri: string | null;
        bookingPhone: string | null;
        phone: string | null;
        website: string | null;
        instagramUrl: string | null;
        instagramHandle: string | null;
        images: Array<{ url: string }>;
      }
    | null;
  campShiftId: string | null;
  campShiftTitle: string | null;
  campShiftDateFrom: Date | null;
  campShiftDateTo: Date | null;
  bookingPriceSnapshot: Prisma.JsonValue | null;
  bookingTotalByn: Prisma.Decimal | null;
  childName: string | null;
  childAge: number | null;
  requestedDate: Date | null;
  requestedTime: string | null;
  session: { id: string; startsAt: Date } | null;
  startsAt?: Date | null;
  business: { name: string; phone: string | null } | null;
  feedback: { rating: number; comment?: string | null } | null;
}): ParentBookingItem {
  const campShiftDateFrom = raw.campShiftDateFrom?.toISOString() ?? null;
  const campShiftDateTo = raw.campShiftDateTo?.toISOString() ?? null;
  const requestedDate = raw.requestedDate?.toISOString() ?? null;
  // Class and service bookings keep the chosen slot on the request itself.
  const session = raw.session
    ? { id: raw.session.id, startsAt: raw.session.startsAt.toISOString() }
    : raw.startsAt
      ? { id: raw.id, startsAt: raw.startsAt.toISOString() }
      : null;

  const display = buildBookingDisplay({
    campShiftId: raw.campShiftId,
    campShiftTitle: raw.campShiftTitle,
    campShiftDateFrom,
    campShiftDateTo,
    offerId: raw.offerId,
    activityId: raw.activityId,
    placeId: raw.placeId,
    offer: raw.offer,
    activity: raw.activity,
    place: raw.place,
    childName: raw.childName,
    childAge: raw.childAge,
    customerName: "",
    requestedDate,
    requestedTime: raw.requestedTime,
    session,
  });

  const coverImageUrl =
    raw.offer?.coverImage ??
    raw.activity?.coverImageUrl ??
    raw.place?.images[0]?.url ??
    null;

  const offerSocialLinks = Array.isArray(raw.offer?.contactSocialLinks)
    ? raw.offer?.contactSocialLinks.filter(
        (item): item is ContactSocialLink =>
          typeof item === "object" && item !== null,
      )
    : [];
  const offerTelegramUrl =
    offerSocialLinks.find((item) => item.network === "telegram")?.url?.trim() ??
    null;
  const offerInstagramUrl =
    offerSocialLinks.find((item) => item.network === "instagram")?.url?.trim() ??
    null;
  const offerPlaceInstagramUrl = resolveInstagramProfileHref(
    raw.offer?.place?.instagramUrl,
    raw.offer?.place?.instagramHandle,
  );
  const activityInstagramUrl = resolveInstagramProfileHref(
    raw.activity?.place?.instagramUrl,
    raw.activity?.place?.instagramHandle,
  );
  const placeInstagramUrl = resolveInstagramProfileHref(
    raw.place?.instagramUrl,
    raw.place?.instagramHandle,
  );
  const organizerInstagramUrl = resolveInstagramProfileHref(
    raw.activity?.organizer?.instagram,
    null,
  );
  const address =
    raw.offer?.place?.formattedAddr ??
    raw.activity?.place?.formattedAddr ??
    raw.place?.formattedAddr ??
    raw.offer?.place?.shortAddress ??
    raw.activity?.place?.shortAddress ??
    raw.place?.shortAddress ??
    null;
  const mapUrl =
    raw.offer?.place?.googleMapsUri ??
    raw.activity?.place?.googleMapsUri ??
    raw.place?.googleMapsUri ??
    null;
  const offerCitySlug = raw.offer ? offerPublicCitySlug(raw.offer) : null;
  const publicHref = raw.activity
    ? publicActivityPath(
        raw.activity.id,
        raw.activity.place?.city?.slug ?? null,
        raw.activity.slug ?? null,
      )
    : raw.offer && offerCitySlug
      ? getOfferPublicPath(raw.offer, offerCitySlug)
      : raw.place
        ? getPlacePublicUrl(raw.place)
        : null;
  const organizerName =
    raw.activity?.organizer?.name ??
    raw.business?.name ??
    raw.offer?.place?.title ??
    raw.place?.title ??
    null;
  // Before a camp confirmation, only published Offer contacts and an
  // explicitly inherited Place source are available to the applicant.
  const pendingCamp = raw.campShiftId !== null && raw.status === BookingStatus.NEW;
  const pendingCampContacts = pendingCamp ? resolvePendingCampContacts({
    contactSource: raw.offer?.contactSource ?? null,
    offerPhone: raw.offer?.contactPhone ?? null,
    offerBookingPhone: raw.offer?.bookingPhone ?? null,
    offerWebsite: raw.offer?.contactWebsite ?? null,
    offerInstagram: offerInstagramUrl,
    placePhone: raw.offer?.place?.phone ?? null,
    placeWebsite: raw.offer?.place?.website ?? null,
    placeInstagram: offerPlaceInstagramUrl ?? null,
  }) : null;
  // Contacts are exposed only after the organizer's response window closed
  // (EXPIRED), after confirmation, or for a pending camp shift. A plain NEW
  // request shows none; EXPIRED uses public publication contacts only (no
  // private business phone).
  const exposeContacts = raw.status !== BookingStatus.NEW || pendingCamp;
  const expired = raw.status === BookingStatus.EXPIRED;
  const organizerPhone = !exposeContacts ? null : pendingCamp
    ? pendingCampContacts?.phone ?? null
    : raw.offer?.contactPhone ??
    raw.offer?.bookingPhone ??
    raw.activity?.bookingPhone ??
    raw.activity?.organizer?.phone ??
    raw.place?.bookingPhone ??
    raw.place?.phone ??
    raw.offer?.place?.phone ??
    raw.activity?.place?.phone ??
    (expired ? null : raw.business?.phone) ??
    null;
  const organizerWebsite = !exposeContacts ? null : pendingCamp
    ? pendingCampContacts?.website ?? null
    : raw.offer?.contactWebsite ??
    raw.activity?.organizer?.website ??
    raw.place?.website ??
    raw.offer?.place?.website ??
    raw.activity?.place?.website ??
    null;
  const organizerTelegramUrl = exposeContacts ? offerTelegramUrl : null;
  const organizerInstagramResolved = !exposeContacts ? null : pendingCamp
    ? pendingCampContacts?.instagram ?? null
    : offerInstagramUrl ||
    organizerInstagramUrl ||
    placeInstagramUrl ||
    activityInstagramUrl ||
    null;
  const organizerMessageUrl =
    organizerTelegramUrl ??
    organizerInstagramResolved ??
    organizerWebsite ??
    null;

  return {
    id: raw.id,
    requestNumber: raw.requestNumber,
    status: raw.status,
    createdAt: raw.createdAt.toISOString(),
    completedAt: raw.completedAt?.toISOString() ?? null,
    rejectedAt: raw.rejectedAt?.toISOString() ?? null,
    display,
    coverImageUrl,
    offerId: raw.offerId,
    activityId: raw.activityId,
    placeId: raw.placeId,
    offer: raw.offer ? { id: raw.offer.id, title: raw.offer.title, slug: raw.offer.slug } : null,
    activity: raw.activity ? { id: raw.activity.id, title: raw.activity.title, slug: raw.activity.slug } : null,
    place: raw.place ? { id: raw.place.id, title: raw.place.title, slug: raw.place.slug } : null,
    businessName: raw.business?.name ?? null,
    publicHref,
    organizerName,
    organizerPhone,
    organizerWebsite,
    organizerInstagramUrl: organizerInstagramResolved,
    organizerTelegramUrl,
    organizerMessageUrl,
    socialLinks: exposeContacts && !pendingCamp
      ? offerSocialLinks.flatMap((item) => {
          const label = item.network === "tiktok" ? "TikTok" : item.network === "youtube" ? "YouTube" : item.network === "other" ? "Соцсеть" : null;
          const url = item.url?.trim();
          return label && url && /^https?:\/\//i.test(url) ? [{ label, url }] : [];
        })
      : [],
    placeName: raw.offer?.place?.title ?? raw.activity?.place?.title ?? raw.place?.title ?? null,
    address,
    mapUrl,
    campShiftId: raw.campShiftId,
    campShiftTitle: raw.campShiftTitle,
    campShiftDateFrom,
    campShiftDateTo,
    bookingPrice: toParentPrice(raw.bookingPriceSnapshot, raw.bookingTotalByn),
    childName: raw.childName,
    childAge: raw.childAge,
    requestedDate,
    requestedTime: raw.requestedTime,
    eventDate: session?.startsAt ?? null,
    hasFeedback: raw.feedback !== null,
    feedbackRating: raw.feedback?.rating ?? null,
    feedbackComment: raw.feedback?.comment ?? null,
    directThreadId: null,
    directAvailable: false,
    directPublicationType: raw.offerId ? "OFFER" : raw.activityId ? "EVENT" : raw.placeId ? "PLACE" : null,
  };
}

/** Resolve at most one date per undated booking in a single user-scoped query.
 * The page is bounded to 100 bookings. Each booking chooses the first active
 * occurrence at/after its creation, otherwise its last active occurrence.
 * No global session limit may let a different event consume its results.
 */
async function withEventDates(items: ParentBookingItem[], userId: string): Promise<ParentBookingItem[]> {
  const undated = items.filter(
    (b) => b.activity && !b.requestedDate && !b.campShiftDateFrom && !b.eventDate,
  );
  if (undated.length === 0) return items;
  const dates = await prisma.$queryRaw<Array<{ id: string; eventDate: Date | null }>>(Prisma.sql`
    SELECT b."id", COALESCE(
      MIN(s."startsAt") FILTER (WHERE s."startsAt" >= b."createdAt"),
      MAX(s."startsAt")
    ) AS "eventDate"
    FROM "BookingRequest" b
    LEFT JOIN "ActivitySession" s ON s."activityId" = b."activityId" AND s."withdrawnAt" IS NULL
    WHERE b."userId" = ${userId} AND b."id" IN (${Prisma.join(undated.map((b) => b.id))})
    GROUP BY b."id"
  `);
  const byBooking = new Map(dates.map((row) => [row.id, row.eventDate?.toISOString() ?? null]));
  return items.map((b) => byBooking.has(b.id) ? { ...b, eventDate: byBooking.get(b.id) ?? null } : b);
}

export async function getParentBookings(userId: string): Promise<ParentBookingsResult> {
  const rows = await prisma.bookingRequest.findMany({
    where: { userId, kind: "STANDARD" },
    select: PARENT_BOOKING_SELECT,
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  const items = await withEventDates(rows.map(mapParentBookingRow), userId);

  const reviewStates = await loadBookingReviewStates(userId, items.flatMap((item) => (item.offerId ? [item.id] : [])));
  for (const item of items) {
    const state = reviewStates.get(item.id);
    if (state) item.offerReview = state;
  }

  // Only withdrawn sessions need a lookup. Keep all reads bounded to the current page.
  const withdrawn = rows.filter(r => r.activityId && r.session?.withdrawnAt && (r.status === "NEW" || r.status === "CONFIRMED"));
  if (withdrawn.length) {
    const changes = await prisma.eventSessionChange.findMany({
      where: { OR: withdrawn.map(r => ({
        oldSessionId: r.session!.id, oldWithdrawnAt: r.session!.withdrawnAt!, businessId: r.businessId,
        activityId: r.activityId!, oldStartsAt: r.session!.startsAt,
      })), noticePhase: { not: "SUPERSEDED" } },
      select: { id: true, activityId: true, businessId: true, oldSessionId: true, newSessionId: true, newStartsAt: true, oldWithdrawnAt: true },
      take: withdrawn.length,
    });
    const future = changes.flatMap(op => op.newSessionId && op.newStartsAt && op.newStartsAt > new Date()
      ? [{ id: op.newSessionId, activityId: op.activityId, startsAt: op.newStartsAt }] : []);
    const available = new Set(future.length ? (await prisma.activitySession.findMany({
      where: { withdrawnAt: null, OR: future, AND: [{ OR: [{ isSaleOpen: true }, { isSaleOpen: null }] }] },
      select: { id: true },
    })).map(s => s.id) : []);
    const bySession = new Map(changes.map(c => [c.oldSessionId, c]));
    const pending = new Map(withdrawn.flatMap(row => {
      const op = bySession.get(row.session!.id);
      return op && op.businessId === row.businessId && op.activityId === row.activityId && row.createdAt <= op.oldWithdrawnAt ? [[row.id, op] as const] : [];
    }));
    const replies = new Set(pending.size ? (await prisma.bookingActivity.findMany({
      where: { id: { in: [...pending].map(([id, op]) => sessionReplyId(op.id, id)) }, actorId: userId },
      select: { bookingId: true },
    })).map(reply => reply.bookingId) : []);
    for (const item of items) {
      const op = pending.get(item.id);
      if (op) item.sessionChange = { operationId: op.id, replacement: op.newSessionId && available.has(op.newSessionId) ? op.newStartsAt?.toISOString() ?? null : null,
        declined: replies.has(item.id) };
    }
  }

  const active = items
    .filter((b) => b.status === BookingStatus.NEW || b.status === BookingStatus.CONFIRMED)
    .sort((a, b) => {
      // CONFIRMED first, then NEW; within each group newest first
      if (a.status === BookingStatus.CONFIRMED && b.status !== BookingStatus.CONFIRMED) return -1;
      if (a.status !== BookingStatus.CONFIRMED && b.status === BookingStatus.CONFIRMED) return 1;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

  const completed = items
    .filter((b) => b.status === BookingStatus.COMPLETED)
    .sort((a, b) =>
      new Date(b.completedAt ?? b.createdAt).getTime() -
      new Date(a.completedAt ?? a.createdAt).getTime(),
    );

  const cancelled = items
    .filter(
      (b) =>
        b.status === BookingStatus.REJECTED ||
        b.status === BookingStatus.CANCELLED ||
        b.status === BookingStatus.EXPIRED,
    )
    .sort((a, b) =>
      new Date(b.rejectedAt ?? b.createdAt).getTime() -
      new Date(a.rejectedAt ?? a.createdAt).getTime(),
    );

  return { active, completed, cancelled };
}
