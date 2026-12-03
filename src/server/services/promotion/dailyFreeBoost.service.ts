import {
  AnalyticsEntityType,
  Prisma,
  UserEventType,
} from "@prisma/client";
import prisma from "@/lib/prisma";
import { getLocalDateKey } from "@/lib/date/localDateKey";
import { DEFAULT_TZ } from "@/server/geo/geoConstants";
import {
  getPublicListingActivityWhere,
} from "@/server/public/publicContentVisibility";
import {
  getBoostablePublishedOfferWhere,
  isOfferBoostSurfacePublic,
  OFFER_BOOST_SURFACE_UNAVAILABLE_REASON,
} from "@/server/services/promotion/boostEligibility";
import { isBoostableOfferProductType } from "@/lib/promotion/boostableOfferTypes";

export type FreeBoostPublicationType = "EVENT" | "OFFER";

export type FreeBoostCandidate = {
  id: string;
  title: string;
  coverImageUrl: string | null;
  publicationType: FreeBoostPublicationType;
  activeBoostUntil: string | null;
  /** Active FREE Boost on this specific publication, not a business-wide quota. */
  activeFreeBoostUntil: string | null;
  eligible: boolean;
  reason: string | null;
};

export class DailyFreeBoostUnavailableError extends Error {
  code = "DAILY_FREE_BOOST_UNAVAILABLE" as const;
}

export class DailyFreeBoostTargetError extends Error {
  code = "DAILY_FREE_BOOST_TARGET_INVALID" as const;
}

const BOOST_DURATION_MS = 24 * 60 * 60 * 1000;

function isDailyUniqueConflict(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

/**
 * Show all publications owned by this Business, not only Boost-eligible ones.
 * The public discovery predicates remain authoritative for eligibility;
 * ineligible rows carry a reason instead of silently disappearing.
 */
export async function getFreeBoostCandidates(params: {
  businessId: string;
  userId: string;
  now?: Date;
}): Promise<FreeBoostCandidate[]> {
  const now = params.now ?? new Date();
  // Do not include publications reassigned to a different Business:
  // creator rights alone do not authorize spending this Business's free quota.
  const eventOwnerWhere: Prisma.ActivityWhereInput = {
    OR: [
      { businessId: params.businessId },
      { ownerUserId: params.userId, businessId: null },
    ],
  };
  const offerOwnerWhere: Prisma.OfferWhereInput = {
    place: {
      OR: [
        { ownerBusinessId: params.businessId },
        { createdByUserId: params.userId, ownerBusinessId: null },
      ],
    },
  };
  const [events, offers, visibleEvents, visibleOffers] = await Promise.all([
    prisma.activity.findMany({
      where: { type: "EVENT", AND: [eventOwnerWhere] },
      select: {
        id: true,
        title: true,
        status: true,
        updatedAt: true,
        coverImage: { select: { publicUrl: true } },
        boosts: {
          where: { startAt: { lte: now }, endAt: { gt: now } },
          orderBy: { endAt: "desc" },
          take: 1,
          select: { endAt: true, isFreeDaily: true, businessId: true },
        },
      },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.offer.findMany({
      where: offerOwnerWhere,
      select: {
        id: true,
        title: true,
        status: true,
        coverImage: true,
        kind: true,
        productType: true,
        archivedAt: true,
        updatedAt: true,
        place: { select: { status: true, archivedAt: true } },
        boosts: {
          where: { startAt: { lte: now }, endAt: { gt: now } },
          orderBy: { endAt: "desc" },
          take: 1,
          select: { endAt: true, isFreeDaily: true, businessId: true },
        },
      },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.activity.findMany({
      where: {
        type: "EVENT",
        AND: [eventOwnerWhere, getPublicListingActivityWhere(now)],
      },
      select: { id: true },
    }),
    prisma.offer.findMany({
      where: { AND: [offerOwnerWhere, getBoostablePublishedOfferWhere(now)] },
      select: { id: true },
    }),
  ]);
  const visibleEventIds = new Set(visibleEvents.map((row) => row.id));
  const visibleOfferIds = new Set(visibleOffers.map((row) => row.id));
  return [
    ...events.map((event) => {
      const eligible = visibleEventIds.has(event.id);
      return {
        id: event.id,
        title: event.title,
        publicationType: "EVENT" as const,
        coverImageUrl: event.coverImage?.publicUrl ?? null,
        activeBoostUntil: event.boosts[0]?.endAt.toISOString() ?? null,
        activeFreeBoostUntil: event.boosts[0]?.isFreeDaily && event.boosts[0]?.businessId === params.businessId
          ? event.boosts[0].endAt.toISOString() : null,
        eligible,
        reason: eligible
          ? null
          : !["PUBLISHED", "PENDING_UPDATE", "SCHEDULED"].includes(event.status)
            ? "Событие не опубликовано"
            : "Событие уже прошло, не имеет будущих дат или скрыто из афиши",
      };
    }),
    ...offers.map((offer) => {
      const eligible = visibleOfferIds.has(offer.id);
      return {
        id: offer.id,
        title: offer.title,
        publicationType: "OFFER" as const,
        coverImageUrl: offer.coverImage ?? null,
        activeBoostUntil: offer.boosts[0]?.endAt.toISOString() ?? null,
        activeFreeBoostUntil: offer.boosts[0]?.isFreeDaily && offer.boosts[0]?.businessId === params.businessId
          ? offer.boosts[0].endAt.toISOString() : null,
        eligible,
        reason: eligible
          ? null
          : !isOfferBoostSurfacePublic()
            ? OFFER_BOOST_SURFACE_UNAVAILABLE_REASON
          : offer.status !== "PUBLISHED" || offer.archivedAt
            ? "Предложение не опубликовано или находится в архиве"
            : !isBoostableOfferProductType(offer.kind, offer.productType)
              ? "Для этого типа предложения Boost пока недоступен"
              : offer.place?.status !== "PUBLISHED" || offer.place?.archivedAt
                ? "Связанное место не опубликовано"
                : "Предложение не отображается в публичном каталоге",
      };
    }),
  ];
}

async function resolveEligibleTarget(params: {
  businessId: string;
  userId: string;
  publicationId: string;
  publicationType: FreeBoostPublicationType;
  now: Date;
}) {
  const candidates = await getFreeBoostCandidates(params);
  return candidates.find(
    (candidate) =>
      candidate.id === params.publicationId &&
      candidate.publicationType === params.publicationType &&
      candidate.eligible,
  ) ?? null;
}

export async function createDailyFreeBoost(params: {
  businessId: string;
  userId: string;
  publicationId: string;
  publicationType: FreeBoostPublicationType;
  now?: Date;
}) {
  const now = params.now ?? new Date();
  // Preserve the legacy calendar-day index, but enforce a rolling 24h quota.
  const dateKey = getLocalDateKey(now, DEFAULT_TZ);
  const target = await resolveEligibleTarget({ ...params, now });
  if (!target) {
    throw new DailyFreeBoostTargetError(
      "Выбрать можно только свою опубликованную и доступную пользователям публикацию.",
    );
  }

  try {
    return await prisma.$transaction(async (tx) => {
      // Serialize free quota on Business. Then lock the target as paid Boost
      // does: free and paid must not activate concurrently on one publication.
      await tx.$queryRaw`SELECT id FROM "Business" WHERE id = ${params.businessId} FOR UPDATE`;
      if (params.publicationType === "EVENT") {
        await tx.$queryRaw`SELECT id FROM "Activity" WHERE id = ${params.publicationId} FOR UPDATE`;
        const event = await tx.activity.findFirst({
          where: {
            id: params.publicationId,
            AND: [
              getPublicListingActivityWhere(now),
              { type: "EVENT" },
              { OR: [
                { businessId: params.businessId },
                { ownerUserId: params.userId, businessId: null },
              ] },
            ],
          },
          select: { id: true },
        });
        if (!event) {
          throw new DailyFreeBoostTargetError("Событие недоступно для продвижения.");
        }
      } else {
        await tx.$queryRaw`SELECT id FROM "Offer" WHERE id = ${params.publicationId} FOR UPDATE`;
        const offer = await tx.offer.findFirst({
          where: {
            id: params.publicationId,
            AND: [
              getBoostablePublishedOfferWhere(now),
              { place: { OR: [
                { ownerBusinessId: params.businessId },
                { createdByUserId: params.userId, ownerBusinessId: null },
              ] } },
            ],
          },
          select: { id: true },
        });
        if (!offer) {
          throw new DailyFreeBoostTargetError("Предложение недоступно для продвижения.");
        }
      }
      const mostRecentFree = await tx.boost.findFirst({
        where: { businessId: params.businessId, isFreeDaily: true },
        orderBy: [{ startAt: "desc" }, { createdAt: "desc" }],
        select: { startAt: true },
      });
      if (
        mostRecentFree &&
        now.getTime() - mostRecentFree.startAt.getTime() < BOOST_DURATION_MS
      ) {
        throw new DailyFreeBoostUnavailableError(
          "Бесплатное поднятие доступно через 24 часа после предыдущего.",
        );
      }

      const activeTargetBoost = await tx.boost.findFirst({
        where: {
          ...(params.publicationType === "EVENT"
            ? { activityId: params.publicationId }
            : { offerId: params.publicationId }),
          startAt: { lte: now },
          endAt: { gt: now },
        },
        select: { id: true },
      });
      if (activeTargetBoost) {
        throw new DailyFreeBoostTargetError(
          "У этой публикации уже действует продвижение. Выберите другую.",
        );
      }

      return tx.boost.create({
        data: {
          businessId: params.businessId,
          offerId:
            params.publicationType === "OFFER" ? params.publicationId : null,
          activityId:
            params.publicationType === "EVENT" ? params.publicationId : null,
          startAt: now,
          endAt: new Date(now.getTime() + BOOST_DURATION_MS),
          durationDays: 1,
          price: new Prisma.Decimal(0),
          currency: "BYN",
          isFreeDaily: true,
          freeDailyDateKey: dateKey,
        },
      });
    });
  } catch (error) {
    if (isDailyUniqueConflict(error)) {
      throw new DailyFreeBoostUnavailableError(
        "Бесплатное поднятие уже использовано за последние 24 часа.",
      );
    }
    throw error;
  }
}

/** Lightweight, fresh snapshot for the inline Boost confirmation dialog. */
export async function getFreeBoostDialogState(params: {
  businessId: string;
  userId: string;
  now?: Date;
}) {
  const now = params.now ?? new Date();
  const [candidates, latestFreeBoost] = await Promise.all([
    getFreeBoostCandidates({ ...params, now }),
    prisma.boost.findFirst({
      where: { businessId: params.businessId, isFreeDaily: true },
      orderBy: [{ startAt: "desc" }, { createdAt: "desc" }],
      select: { startAt: true },
    }),
  ]);
  const nextFreeAt = latestFreeBoost
    ? new Date(latestFreeBoost.startAt.getTime() + BOOST_DURATION_MS)
    : null;
  return {
    candidates,
    availableToday: !nextFreeAt || now >= nextFreeAt,
    nextFreeAt: nextFreeAt && now < nextFreeAt ? nextFreeAt.toISOString() : null,
  };
}

export async function getDailyFreeBoostDashboardData(params: {
  businessId: string;
  userId: string;
  now?: Date;
}) {
  const now = params.now ?? new Date();
  const [candidates, latestFreeBoost] = await Promise.all([
    getFreeBoostCandidates({ ...params, now }),
    prisma.boost.findFirst({
      where: { businessId: params.businessId, isFreeDaily: true },
      orderBy: [{ startAt: "desc" }, { createdAt: "desc" }],
      include: {
        offer: { select: { title: true } },
        activity: { select: { title: true } },
      },
    }),
  ]);

  const nextFreeAt = latestFreeBoost
    ? new Date(latestFreeBoost.startAt.getTime() + BOOST_DURATION_MS)
    : null;
  if (!latestFreeBoost || !nextFreeAt || now >= nextFreeAt) {
    return { availableToday: true, nextFreeAt: null, candidates, boost: null };
  }
  const boost = latestFreeBoost;

  const publicationType = boost.activityId
    ? ("EVENT" as const)
    : ("OFFER" as const);
  const publicationId = boost.activityId ?? boost.offerId!;
  const metricRows = await prisma.userEvent.groupBy({
    by: ["eventType"],
    where: {
      entityType:
        publicationType === "EVENT"
          ? AnalyticsEntityType.EVENT
          : AnalyticsEntityType.OFFER,
      entityId: publicationId,
      createdAt: {
        gte: boost.startAt,
        lte: now < boost.endAt ? now : boost.endAt,
      },
      eventType: {
        in: [
          UserEventType.PAGE_VIEW,
          UserEventType.CARD_VIEW,
          UserEventType.SAVE,
          UserEventType.PLAN_ADD,
          UserEventType.CTA_CLICK,
        ],
      },
    },
    _count: { _all: true },
  });
  const count = (types: UserEventType[]) =>
    metricRows
      .filter((row) => types.includes(row.eventType))
      .reduce((sum, row) => sum + row._count._all, 0);

  return {
    availableToday: false,
    nextFreeAt,
    candidates,
    boost: {
      id: boost.id,
      publicationId,
      publicationType,
      publicationTitle: boost.activity?.title ?? boost.offer?.title ?? "Публикация",
      startAt: boost.startAt,
      endAt: boost.endAt,
      metrics: {
        views: count([UserEventType.PAGE_VIEW, UserEventType.CARD_VIEW]),
        saves: count([UserEventType.SAVE, UserEventType.PLAN_ADD]),
        ctaClicks: count([UserEventType.CTA_CLICK]),
      },
    },
  };
}
