import { hasFullPublicReleaseScope, isDeferredPublicFeatureEnabled } from "@/lib/config/publicReleaseScope";
import type { Prisma } from "@prisma/client";
import { ActivityType, ContentStatus, ScheduleMode } from "@prisma/client";
import { getLocalDateKey, localWallClockToUtc } from "@/lib/date/localDateKey";
import {
  activityOwnerBusinessActiveWhere,
  placeOwnerBusinessActiveWhere,
} from "@/server/business/businessOperationalPrisma";

export { activityOwnerBusinessActiveWhere, placeOwnerBusinessActiveWhere };

/**
 * Canonical public visibility for articles.
 *
 * `noindex` is deliberately not part of this predicate: it controls search
 * engine indexing, not whether a user may read the article by URL.
 */
export function getPublicPublishedArticleWhere(): Prisma.ArticleWhereInput {
  return {
    status: ContentStatus.PUBLISHED,
    // Breaking News is a publication type, not a journal section: its editor
    // intentionally saves categoryId=null. Regular articles and collections
    // still require an active ARTICLE category.
    AND: [{
      OR: [
        { publicationType: "BREAKING_NEWS" },
        { category: { publicationType: "ARTICLE", isActive: true, archivedAt: null } },
      ],
    }],
  };
}

/**
 * Public Page detail/direct-link visibility.
 * UNLISTED pages are intentionally readable by direct URL but must not be
 * exposed in indexes/sitemaps.
 */
export function getPublicPageDetailWhere(): Prisma.PageWhereInput {
  return {
    status: "PUBLISHED",
    visibility: { in: ["PUBLIC", "UNLISTED"] },
  };
}

/** Public Page discovery/index visibility (sitemaps, listings). */
export function getPublicPageIndexWhere(): Prisma.PageWhereInput {
  return {
    status: "PUBLISHED",
    visibility: "PUBLIC",
  };
}

/** Public Route detail/direct-link visibility. */
export function getPublicRouteDetailWhere(): Prisma.RouteWhereInput {
  return {
    status: "PUBLISHED",
    visibility: { in: ["PUBLIC", "UNLISTED"] },
  };
}

/** Public Route discovery/index visibility. */
export function getPublicRouteIndexWhere(): Prisma.RouteWhereInput {
  return {
    status: "PUBLISHED",
    visibility: "PUBLIC",
  };
}

/**
 * Публичная выдача событий: «живые» карточки = не черновик, не первичная модерация, не правки/отклонено/удалено.
 * Используем `notIn`, а не `in: [PUBLISHED, PENDING_UPDATE]`: иначе часть рантаймов Prisma/Turbopack
 * валидирует массив `in` против устаревшего списка enum и падает на PENDING_UPDATE даже при актуальной БД.
 *
 * Важно: здесь намеренно сохраняется текущая семантика PENDING_UPDATE как
 * публичного live-состояния. Она будет убрана только при миграции Event на
 * revision-based publication lifecycle, а не в visibility-foundation.
 */
const HIDDEN_ACTIVITY_STATUSES = [
  ContentStatus.DRAFT, ContentStatus.PENDING, ContentStatus.NEEDS_REVISION,
  ContentStatus.REJECTED, ContentStatus.ARCHIVED, ContentStatus.DELETED,
];

function publicListingActivityStatusWhere(): Prisma.ActivityWhereInput {
  return { status: { notIn: HIDDEN_ACTIVITY_STATUSES } };
}

/** Scalar counterpart of the public detail predicate, for already loaded rows. */
export function isPublicActivityDetailVisible(activity: {
  status: string;
  owner: { business: { operationalStatus: string } | null } | null;
}): boolean {
  return !HIDDEN_ACTIVITY_STATUSES.some(status => status === activity.status) &&
    activity.owner != null && (activity.owner.business == null || activity.owner.business.operationalStatus === "ACTIVE");
}

/**
 * Публичная видимость места: PUBLISHED + не архив + владелец без отключённого бизнеса.
 * Не меняет статусы сущностей — только правило выборки.
 */
export function getPublicPublishedPlaceWhere(
  now: Date = new Date()
): Prisma.PlaceWhereInput {
  void now;
  return {
    AND: [
      { status: "PUBLISHED" },
      { archivedAt: null },
      placeOwnerBusinessActiveWhere,
    ],
  };
}

/**
 * Событие не истекло для публичной выдачи (доп. к PUBLISHED и активному бизнесу).
 */
export function getActivityNotExpiredForPublicWhere(
  now: Date = new Date()
): Prisma.ActivityWhereInput {
  return {
    OR: [
      { nextOccurrenceAt: { gte: now } },
      /**
       * Denormalized `nextOccurrenceAt` can lag behind session rewrites during edits.
       * Public feeds should still surface an event as soon as it has a future ACTIVE session.
       * Withdrawn source sessions are historical lifecycle rows, not availability.
       */
      {
        sessions: { some: { startsAt: { gte: now }, withdrawnAt: null } },
      },
      /**
       * Long-lived schedules without a materialized next occurrence remain public.
       * Keep this independent from the future-session fallback above so Prisma emits
       * only one ActivitySession existence subquery instead of a duplicate correlated
       * subplan for the same `startsAt >= now` predicate.
       */
      {
        AND: [
          { nextOccurrenceAt: null },
          {
            scheduleMode: {
              in: [
                ScheduleMode.ALWAYS,
                ScheduleMode.ON_DEMAND,
                ScheduleMode.RECURRING,
              ],
            },
          },
        ],
      },
    ],
  };
}

/**
 * Поиск: прошедшие события не показываем, сегодняшние остаются до конца дня по Минску.
 * Тип расписания не продлевает событие, у которого были даты и все они прошли
 * (то же правило PAST, что в getEventTemporalState). Не-события по датам не режем.
 */
export function getSearchableActivityDateWhere(now: Date = new Date()): Prisma.ActivityWhereInput {
  const dayStart = localWallClockToUtc(getLocalDateKey(now), "00:00");
  return {
    OR: [
      { type: { not: ActivityType.EVENT } },
      {
        AND: [
          getActivityNotExpiredForPublicWhere(dayStart),
          {
            NOT: {
              AND: [
                { OR: [{ nextOccurrenceAt: null }, { nextOccurrenceAt: { lt: dayStart } }] },
                { sessions: { some: { withdrawnAt: null } } },
                { sessions: { none: { withdrawnAt: null, startsAt: { gte: dayStart } } } },
              ],
            },
          },
        ],
      },
    ],
  };
}

/** Публичная лента активностей / событий (только будущие/актуальные) */
export function getPublicListingActivityWhere(
  now: Date = new Date()
): Prisma.ActivityWhereInput {
  return {
    AND: [
      publicListingActivityStatusWhere(),
      activityOwnerBusinessActiveWhere,
      getActivityNotExpiredForPublicWhere(now),
    ],
  };
}

/**
 * Публичная detail-страница события: без фильтра по дате.
 * Позволяет открывать прошедшие события по прямой ссылке (SEO).
 * Проверяет только статус публикации и активность бизнеса.
 */
export function getPublicActivityDetailWhere(): Prisma.ActivityWhereInput {
  return {
    AND: [
      publicListingActivityStatusWhere(),
      activityOwnerBusinessActiveWhere,
    ],
  };
}

/** Публичные офферы: через место, а занятия только онлайн — через бизнес. */
export function getPublicPublishedOfferWhere(
  now: Date = new Date()
): Prisma.OfferWhereInput {
  return {
    AND: [
      { status: "PUBLISHED" },
      { archivedAt: null },
      {
        OR: [
          { place: getPublicPublishedPlaceWhere(now) },
          // Online-only class without a Place: the business itself must be active.
          {
            placeId: null,
            classFormat: "ONLINE",
            productType: { in: ["REGULAR_ACTIVITY", "ONE_TIME_ACTIVITY"] },
            ownerBusiness: { operationalStatus: "ACTIVE" },
          },
        ],
      },
    ],
  };
}

export {
  getPlanActivityPublicAvailability,
  isPlacePubliclyVisible,
  type PlanActivityPublicAvailability,
} from "@/lib/plan/publicVisibility";

/**
 * Public release scope, separate from publication visibility.
 * Internal business operations retain the original predicate.
 */
export function getReleaseScopedPublicOfferWhere(
  now: Date = new Date(),
): Prisma.OfferWhereInput {
  const published = getPublicPublishedOfferWhere(now);

  if (hasFullPublicReleaseScope()) return published;

  const permitted = ["PLACE_VISIT"];
  if (isDeferredPublicFeatureEnabled("classes")) {
    permitted.push("ONE_TIME_ACTIVITY", "REGULAR_ACTIVITY");
  }
  // Camps follow their own release flag, independent of «Занятия» (LX-05).
  if (isDeferredPublicFeatureEnabled("camps")) {
    permitted.push("CAMP");
  }
  if (isDeferredPublicFeatureEnabled("birthday")) {
    permitted.push("PARTY_SERVICE", "PARTY_PACKAGE");
  }

  return {
    AND: [
      published,
      { productType: { in: permitted as import("@prisma/client").OfferProductType[] } },
    ],
  };
}
