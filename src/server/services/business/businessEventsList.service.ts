import prisma from "@/lib/prisma";
import { countRosterPeople } from "@/lib/business/eventRosterScope";
import { getLocalDateKey, localWallClockToUtc } from "@/lib/date/localDateKey";
import { ActivityType, PromotionPublicationType, PromotionStatus, PublicationType } from "@prisma/client";
import {
  businessEventListViewWhere,
  excludeGhostEventDrafts,
  type BusinessEventListView,
} from "@/lib/business/eventListWhere";
import { getEventTemporalState, type EventTemporalState } from "@/lib/events/eventTemporalState";
import { getActiveBoostEndByActivityIds } from "@/server/services/promotion/boostPerformance.service";
import {
  getFreeBoostCandidates,
  type FreeBoostCandidate,
} from "@/server/services/promotion/dailyFreeBoost.service";

/**
 * Единый серверный источник данных списка событий бизнес-кабинета.
 * Его используют ОБА маршрута (`/business/events` и
 * `/business/publications/events`), чтобы дата, статус по расписанию и
 * доступность Boost не расходились между страницами.
 */

export type EventSessionInfo = {
  lastSessionStart: Date | null;
  nextSessionStart: Date | null;
};

/** Дата на карточке: ближайший будущий сеанс → последний прошедший → nextOccurrenceAt. */
export function resolveDisplayOccurrenceAt(
  sessions: EventSessionInfo,
  nextOccurrenceAt: Date | null,
): Date | null {
  return sessions.nextSessionStart ?? sessions.lastSessionStart ?? nextOccurrenceAt;
}

/** Состояние по расписанию строится по последнему неотозванному сеансу. */
export function resolveEventTemporalState(params: {
  scheduleMode: Parameters<typeof getEventTemporalState>[0]["scheduleMode"];
  nextOccurrenceAt: Date | null;
  sessions: EventSessionInfo;
  now: Date;
}): EventTemporalState {
  return getEventTemporalState({
    scheduleMode: params.scheduleMode,
    nextOccurrenceAt: params.nextOccurrenceAt,
    sessions: params.sessions.lastSessionStart
      ? [{ startsAt: params.sessions.lastSessionStart }]
      : [],
    now: params.now,
  });
}

/** Boost блокируется на сервере: публикация не подходит или уже продвигается. */
export function resolveBoostState(candidate: FreeBoostCandidate | undefined): { boostDisabled: boolean } {
  return { boostDisabled: !candidate?.eligible || Boolean(candidate.activeBoostUntil) };
}

export async function getBusinessEventsList(params: {
  userId: string;
  businessId: string;
  view: BusinessEventListView;
  /** Один момент времени на всю выборку (и для тестов). */
  now?: Date;
}) {
  const { userId, businessId, view } = params;
  const now = params.now ?? new Date();

  const activities = await prisma.activity.findMany({
    where: {
      OR: [{ ownerUserId: userId }, { businessId }],
      type: ActivityType.EVENT,
      ...businessEventListViewWhere(view, now),
      ...excludeGhostEventDrafts(),
    },
    include: {
      coverImage: { select: { publicUrl: true } },
      place: {
        select: {
          id: true,
          title: true,
          city: { select: { slug: true } },
        },
      },
      images: { orderBy: { sortOrder: "asc" } },
    },
    orderBy: { createdAt: "desc" },
  });

  const activityIds = activities.map((activity) => activity.id);
  // Authored events may belong to another business; never expose that
  // business's bookings in the current tenant's event actions.
  const ownedActivityIds = activities.filter((activity) => activity.businessId === businessId)
    .map((activity) => activity.id);
  const today = localWallClockToUtc(getLocalDateKey(now), "00:00");
  const sessionWhere = { activityId: { in: activityIds }, withdrawnAt: null };

  const [
    activePromotions,
    activeBoostEndByActivity,
    lastSessions,
    upcomingSessions,
    boostList,
    bookingHistory,
    upcomingBookings,
  ] = await Promise.all([
    activityIds.length === 0
      ? Promise.resolve([])
      : prisma.promotion.findMany({
          where: {
            businessId,
            publicationType: PromotionPublicationType.EVENT,
            publicationId: { in: activityIds },
            status: PromotionStatus.ACTIVE,
          },
          select: { publicationId: true },
        }),
    getActiveBoostEndByActivityIds(activityIds, now),
    // Одна агрегация на все события, строк не больше числа событий.
    activityIds.length === 0
      ? Promise.resolve([])
      : prisma.activitySession.groupBy({
          by: ["activityId"],
          where: sessionWhere,
          _max: { startsAt: true },
        }),
    activityIds.length === 0
      ? Promise.resolve([])
      : prisma.activitySession.groupBy({
          by: ["activityId"],
          where: { ...sessionWhere, startsAt: { gte: now } },
          _min: { startsAt: true },
        }),
    getFreeBoostCandidates({ businessId, userId, now }),
    // Historical eligibility includes rejected, cancelled and elapsed requests.
    // One grouped query serves the entire list, never one query per event.
    ownedActivityIds.length === 0
      ? Promise.resolve([])
      : prisma.bookingRequest.groupBy({
          by: ["activityId"],
          where: {
            businessId,
            publicationType: PublicationType.EVENT,
            activityId: { in: ownedActivityIds },
          },
          _count: { _all: true },
        }),
    // Число на значке участников: люди в действующих заявках на сегодня и позже.
    ownedActivityIds.length === 0
      ? Promise.resolve([])
      : prisma.bookingRequest.groupBy({
          by: ["activityId", "selectedSessionId", "requestedDate", "requestedTime"],
          where: {
            businessId,
            publicationType: PublicationType.EVENT,
            kind: "STANDARD",
            status: { in: ["NEW", "CONFIRMED"] },
            activityId: { in: ownedActivityIds },
            OR: [
              { session: { startsAt: { gte: today }, withdrawnAt: null } },
              { requestedDate: { gte: new Date(getLocalDateKey(now)) } },
            ],
          },
          _sum: { adultsCount: true, childrenCount: true },
        }),
  ]);

  const lastSessionStartByActivity = new Map(
    lastSessions.flatMap((row) =>
      row._max.startsAt ? [[row.activityId, row._max.startsAt] as const] : [],
    ),
  );
  const nextSessionStartByActivity = new Map(
    upcomingSessions.flatMap((row) =>
      row._min.startsAt ? [[row.activityId, row._min.startsAt] as const] : [],
    ),
  );
  const activityIdsWithBookingHistory = new Set(
    bookingHistory.filter((row) => row.activityId !== null && row._count._all > 0)
      .map((row) => row.activityId),
  );
  // Сеансы нужны только событиям с действующими заявками.
  const bookedIds = [...new Set(upcomingBookings.flatMap((row) => (row.activityId ? [row.activityId] : [])))];
  const rosterSessions = bookedIds.length === 0 ? [] : await prisma.activitySession.findMany({
    where: { activityId: { in: bookedIds }, withdrawnAt: null, startsAt: { gte: today } },
    select: { id: true, activityId: true, startsAt: true },
  });
  const bookedByActivity = countRosterPeople(
    rosterSessions,
    upcomingBookings.map((row) => ({ ...row, people: (row._sum.adultsCount ?? 0) + (row._sum.childrenCount ?? 0) })),
    new Set(activities.filter((a) => a.bookingMode === "USE_PUBLICATION_DATES").map((a) => a.id)),
  );
  const ownedIds = new Set(ownedActivityIds);
  const activePromotionIds = new Set(activePromotions.map((promotion) => promotion.publicationId));
  const boostCandidates = new Map(
    boostList
      .filter((candidate) => candidate.publicationType === "EVENT")
      .map((candidate) => [candidate.id, candidate]),
  );

  return activities
    .map((activity) => {
      const boostEndsAt = activeBoostEndByActivity.get(activity.id) ?? null;
      const sessions: EventSessionInfo = {
        lastSessionStart: lastSessionStartByActivity.get(activity.id) ?? null,
        nextSessionStart: nextSessionStartByActivity.get(activity.id) ?? null,
      };
      return {
        ...activity,
        displayOccurrenceAt: resolveDisplayOccurrenceAt(sessions, activity.nextOccurrenceAt),
        temporalState: resolveEventTemporalState({
          scheduleMode: activity.scheduleMode,
          nextOccurrenceAt: activity.nextOccurrenceAt,
          sessions,
          now,
        }),
        isPromoted:
          activePromotionIds.has(activity.id) || boostEndsAt !== null,
        ...resolveBoostState(boostCandidates.get(activity.id)),
        boostEndsAt,
        hasBookingHistory: activityIdsWithBookingHistory.has(activity.id),
        // null — у события нет записи и участников показывать негде.
        participants: ownedIds.has(activity.id) && (activityIdsWithBookingHistory.has(activity.id)
          || (activity.bookingEnabled && activity.bookingMode !== null && activity.bookingMode !== "NONE" && activity.bookingMode !== "EXTERNAL"))
          ? (bookedByActivity.get(activity.id) ?? 0) : null,
      };
    })
    .sort((a, b) => Number(b.isPromoted) - Number(a.isPromoted));
}

export type BusinessEventListItem = Awaited<ReturnType<typeof getBusinessEventsList>>[number];
