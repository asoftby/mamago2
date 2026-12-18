import {
  ContentStatus,
  MediaEntityType,
  OfferStatus,
  Prisma,
  PrismaClient,
} from "@prisma/client";
import {
  buildContentDependencySummary,
  blockingDependencyItems,
  type ContentDependencyItem,
  type ContentDependencySummary,
} from "@/lib/admin/contentDependencySummary";
import { hardDeleteBlockMessage } from "@/lib/admin/contentDependencySummary";

type DbClient = Prisma.TransactionClient | PrismaClient;

export type PlaceRelationCounts = {
  activitiesTotal: number;
  activitiesNonDraft: number;
  offersTotal: number;
  offersNonDraft: number;
  bookingRequests: number;
  childrenTotal: number;
  childrenNonDraft: number;
  eventVenues: number;
  routeStops: number;
  reviews: number;
  articles: number;
  planItems: number;
  placeIdeas: number;
  claimRequests: number;
  revisions: number;
  images: number;
  mediaUsage: number;
  importedRecords: number;
};

const PLACE_COUNT_SELECT = {
  activities: true,
  offers: true,
  bookingRequests: true,
  children: true,
  eventVenues: true,
  routeStops: true,
  reviews: true,
  relatedArticles: true,
  planItems: true,
  placeIdeas: true,
  claimRequests: true,
  revisions: true,
  images: true,
  importedRecords: true,
} as const;

export async function loadPlaceRelationCounts(
  placeId: string,
  prisma: DbClient,
): Promise<PlaceRelationCounts> {
  const [
    placeCounts,
    activitiesNonDraft,
    offersNonDraft,
    childrenNonDraft,
    mediaUsage,
  ] = await Promise.all([
    prisma.place.findUnique({
      where: { id: placeId },
      select: { _count: { select: PLACE_COUNT_SELECT } },
    }),
    prisma.activity.count({
      where: { placeId, status: { not: ContentStatus.DRAFT } },
    }),
    prisma.offer.count({
      where: { placeId, status: { not: OfferStatus.DRAFT } },
    }),
    prisma.place.count({
      where: { parentPlaceId: placeId, status: { not: ContentStatus.DRAFT } },
    }),
    prisma.mediaUsage.count({
      where: { entityType: MediaEntityType.PLACE, entityId: placeId },
    }),
  ]);

  const counts = placeCounts?._count;

  return {
    activitiesTotal: counts?.activities ?? 0,
    activitiesNonDraft,
    offersTotal: counts?.offers ?? 0,
    offersNonDraft,
    bookingRequests: counts?.bookingRequests ?? 0,
    childrenTotal: counts?.children ?? 0,
    childrenNonDraft,
    eventVenues: counts?.eventVenues ?? 0,
    routeStops: counts?.routeStops ?? 0,
    reviews: counts?.reviews ?? 0,
    articles: counts?.relatedArticles ?? 0,
    planItems: counts?.planItems ?? 0,
    placeIdeas: counts?.placeIdeas ?? 0,
    claimRequests: counts?.claimRequests ?? 0,
    revisions: counts?.revisions ?? 0,
    images: counts?.images ?? 0,
    mediaUsage,
    importedRecords: counts?.importedRecords ?? 0,
  };
}

export function buildPlaceDependencyItems(
  counts: PlaceRelationCounts,
  options?: { placeId?: string },
): ContentDependencyItem[] {
  const placeId = options?.placeId;
  const offersHref = placeId
    ? `/admin/content/offers?placeId=${encodeURIComponent(placeId)}`
    : "/admin/content/offers";
  const eventsHref = placeId
    ? `/admin/content/events?placeId=${encodeURIComponent(placeId)}`
    : "/admin/content/events";

  return [
    {
      type: "activities",
      label: "События",
      count: Math.max(counts.activitiesTotal, counts.activitiesNonDraft),
      blocking: counts.activitiesNonDraft > 0,
      href: eventsHref,
    },
    {
      type: "offers",
      label: "Предложения",
      count: Math.max(counts.offersTotal, counts.offersNonDraft),
      blocking: counts.offersNonDraft > 0,
      href: offersHref,
    },
    {
      type: "routeStops",
      label: "Маршруты",
      count: counts.routeStops,
      blocking: counts.routeStops > 0,
    },
    {
      type: "reviews",
      label: "Отзывы",
      count: counts.reviews,
      blocking: counts.reviews > 0,
    },
    {
      type: "bookingRequests",
      label: "Заявки на бронирование",
      count: counts.bookingRequests,
      blocking: counts.bookingRequests > 0,
    },
    {
      type: "children",
      label: "Дочерние локации",
      count: Math.max(counts.childrenTotal, counts.childrenNonDraft),
      blocking: counts.childrenNonDraft > 0,
    },
    {
      type: "articles",
      label: "Статьи",
      count: counts.articles,
      blocking: counts.articles > 0,
      href: "/admin/content/publications",
    },
    {
      type: "planItems",
      label: "Планы",
      count: counts.planItems,
      blocking: counts.planItems > 0,
    },
    {
      type: "eventVenues",
      label: "Площадки событий",
      count: counts.eventVenues,
      blocking: counts.eventVenues > 0,
    },
    {
      type: "claimRequests",
      label: "Заявки на владение",
      count: counts.claimRequests,
      blocking: counts.claimRequests > 0,
    },
    {
      type: "placeIdeas",
      label: "Идеи",
      count: counts.placeIdeas,
      blocking: counts.placeIdeas > 0,
    },
    {
      type: "images",
      label: "Изображения",
      count: counts.images,
      blocking: false,
    },
    {
      type: "mediaUsage",
      label: "Медиа",
      count: counts.mediaUsage,
      blocking: false,
    },
    {
      type: "revisions",
      label: "Редакции",
      count: counts.revisions,
      blocking: false,
    },
    {
      type: "importedRecords",
      label: "Импорт",
      count: counts.importedRecords,
      blocking: false,
    },
  ];
}

export async function getPlaceDependencySummary(
  placeId: string,
  prisma: DbClient,
): Promise<ContentDependencySummary> {
  const counts = await loadPlaceRelationCounts(placeId, prisma);
  return buildContentDependencySummary(
    buildPlaceDependencyItems(counts, { placeId }),
  );
}

export async function loadPlacesRelationCountsBatch(
  placeIds: string[],
  prisma: DbClient,
): Promise<Map<string, PlaceRelationCounts>> {
  const result = new Map<string, PlaceRelationCounts>();
  if (placeIds.length === 0) {
    return result;
  }

  const [places, nonDraftOffers, nonDraftActivities, nonDraftChildren, mediaUsage] =
    await Promise.all([
      prisma.place.findMany({
        where: { id: { in: placeIds } },
        select: {
          id: true,
          _count: { select: PLACE_COUNT_SELECT },
        },
      }),
      prisma.offer.groupBy({
        by: ["placeId"],
        where: {
          placeId: { in: placeIds },
          status: { not: OfferStatus.DRAFT },
        },
        _count: { _all: true },
      }),
      prisma.activity.groupBy({
        by: ["placeId"],
        where: {
          placeId: { in: placeIds },
          status: { not: ContentStatus.DRAFT },
        },
        _count: { _all: true },
      }),
      prisma.place.groupBy({
        by: ["parentPlaceId"],
        where: {
          parentPlaceId: { in: placeIds },
          status: { not: ContentStatus.DRAFT },
        },
        _count: { _all: true },
      }),
      prisma.mediaUsage.groupBy({
        by: ["entityId"],
        where: {
          entityType: MediaEntityType.PLACE,
          entityId: { in: placeIds },
        },
        _count: { _all: true },
      }),
    ]);

  const nonDraftOffersByPlace = new Map(
    nonDraftOffers.map((row) => [row.placeId, row._count._all]),
  );
  const nonDraftActivitiesByPlace = new Map(
    nonDraftActivities
      .filter((row): row is typeof row & { placeId: string } => row.placeId != null)
      .map((row) => [row.placeId, row._count._all]),
  );
  const nonDraftChildrenByPlace = new Map(
    nonDraftChildren
      .filter(
        (row): row is typeof row & { parentPlaceId: string } =>
          row.parentPlaceId != null,
      )
      .map((row) => [row.parentPlaceId, row._count._all]),
  );
  const mediaUsageByPlace = new Map(
    mediaUsage.map((row) => [row.entityId, row._count._all]),
  );

  for (const place of places) {
    const counts = place._count;
    result.set(place.id, {
      activitiesTotal: counts.activities,
      activitiesNonDraft: nonDraftActivitiesByPlace.get(place.id) ?? 0,
      offersTotal: counts.offers,
      offersNonDraft: nonDraftOffersByPlace.get(place.id) ?? 0,
      bookingRequests: counts.bookingRequests,
      childrenTotal: counts.children,
      childrenNonDraft: nonDraftChildrenByPlace.get(place.id) ?? 0,
      eventVenues: counts.eventVenues,
      routeStops: counts.routeStops,
      reviews: counts.reviews,
      articles: counts.relatedArticles,
      planItems: counts.planItems,
      placeIdeas: counts.placeIdeas,
      claimRequests: counts.claimRequests,
      revisions: counts.revisions,
      images: counts.images,
      mediaUsage: mediaUsageByPlace.get(place.id) ?? 0,
      importedRecords: counts.importedRecords,
    });
  }

  return result;
}

export async function getPlacesDependencySummariesBatch(
  placeIds: string[],
  prisma: DbClient,
): Promise<Map<string, ContentDependencySummary>> {
  const countsByPlace = await loadPlacesRelationCountsBatch(placeIds, prisma);
  const summaries = new Map<string, ContentDependencySummary>();

  for (const [placeId, counts] of countsByPlace) {
    summaries.set(
      placeId,
      buildContentDependencySummary(
        buildPlaceDependencyItems(counts, { placeId }),
      ),
    );
  }

  return summaries;
}

export function derivePlaceDeletePreflight(params: {
  status: ContentStatus;
  archivedAt: Date | null;
  dependencySummary: ContentDependencySummary;
}): {
  allowed: boolean;
  reasons: string[];
  message?: string;
  dependencySummary: ContentDependencySummary;
} {
  const reasons: string[] = [];

  if (params.status !== ContentStatus.DRAFT) {
    reasons.push("statusNotDraft");
  }
  if (params.archivedAt) {
    reasons.push("archived");
  }
  for (const item of blockingDependencyItems(params.dependencySummary)) {
    reasons.push(item.type);
  }

  const allowed = reasons.length === 0;

  return {
    allowed,
    reasons,
    message: allowed ? undefined : hardDeleteBlockMessage(reasons),
    dependencySummary: params.dependencySummary,
  };
}

export function derivePlaceArchivedDeletePreflight(params: {
  archivedAt: Date | null;
  dependencySummary: ContentDependencySummary;
}): {
  allowed: boolean;
  reasons: string[];
  message?: string;
  dependencySummary: ContentDependencySummary;
} {
  const reasons: string[] = [];

  if (!params.archivedAt) {
    reasons.push("notArchived");
  }
  for (const item of blockingDependencyItems(params.dependencySummary)) {
    reasons.push(item.type);
  }

  const allowed = reasons.length === 0;

  return {
    allowed,
    reasons,
    message: allowed ? undefined : hardDeleteBlockMessage(reasons),
    dependencySummary: params.dependencySummary,
  };
}

export type OfferRelationCounts = {
  bookingRequests: number;
  boosts: number;
  packageComponents: number;
};

export type ActivityRelationCounts = {
  bookingRequests: number;
  planItems: number;
  boosts?: number;
  promotions?: number;
  ideas?: number;
  journalLinks?: number;
  directThreads?: number;
  bookingReoffers?: number;
  importedRecords?: number;
  sessionHistory?: number;
  feedbackReactions?: number;
};

const EMPTY_DEPENDENCY_SUMMARY: ContentDependencySummary = {
  total: 0,
  blockingTotal: 0,
  items: [],
};

export function buildOfferDependencyItems(
  counts: OfferRelationCounts,
): ContentDependencyItem[] {
  return [
    {
      type: "bookingRequests",
      label: "Заявки на бронирование",
      count: counts.bookingRequests,
      blocking: counts.bookingRequests > 0,
    },
    {
      type: "boosts",
      label: "Бусты",
      count: counts.boosts,
      blocking: counts.boosts > 0,
    },
    {
      type: "packageComponents",
      label: "Компоненты пакета",
      count: counts.packageComponents,
      blocking: counts.packageComponents > 0,
    },
  ];
}

export function buildActivityDependencyItems(
  counts: ActivityRelationCounts,
): ContentDependencyItem[] {
  return [
    {
      type: "bookingRequests",
      label: "Заявки на бронирование",
      count: counts.bookingRequests,
      blocking: counts.bookingRequests > 0,
    },
    {
      type: "planItems",
      label: "Планы",
      count: counts.planItems,
      blocking: counts.planItems > 0,
    },
    ...([
      ["eventBoosts", "История продвижения", counts.boosts],
      ["promotions", "Кампании продвижения", counts.promotions],
      ["ideas", "Сохранённые идеи пользователей", counts.ideas],
      ["journalLinks", "Связи с Журналом", counts.journalLinks],
      ["directThreads", "Переписка", counts.directThreads],
      ["bookingReoffers", "История повторных предложений записи", counts.bookingReoffers],
      ["importedRecords", "История импорта", counts.importedRecords],
      ["sessionHistory", "Сеансы с историей записи", counts.sessionHistory],
      ["feedbackReactions", "Отзывы и реакции", counts.feedbackReactions],
    ] as const).map(([type, label, count]) => ({
      type, label, count: count ?? 0, blocking: (count ?? 0) > 0,
    })),
  ];
}

async function loadOfferPackageComponentCounts(
  offerIds: string[],
  prisma: DbClient,
): Promise<Map<string, number>> {
  const result = new Map<string, number>();
  if (offerIds.length === 0) {
    return result;
  }

  const [asPackage, asRef] = await Promise.all([
    prisma.packageComponent.groupBy({
      by: ["packageId"],
      where: { packageId: { in: offerIds } },
      _count: { _all: true },
    }),
    prisma.packageComponent.groupBy({
      by: ["refOfferId"],
      where: { refOfferId: { in: offerIds } },
      _count: { _all: true },
    }),
  ]);

  for (const row of asPackage) {
    result.set(row.packageId, (result.get(row.packageId) ?? 0) + row._count._all);
  }
  for (const row of asRef) {
    if (!row.refOfferId) continue;
    result.set(
      row.refOfferId,
      (result.get(row.refOfferId) ?? 0) + row._count._all,
    );
  }

  return result;
}

export async function loadOfferRelationCounts(
  offerId: string,
  prisma: DbClient,
): Promise<OfferRelationCounts> {
  const batch = await loadOffersRelationCountsBatch([offerId], prisma);
  return (
    batch.get(offerId) ?? {
      bookingRequests: 0,
      boosts: 0,
      packageComponents: 0,
    }
  );
}

export async function loadOffersRelationCountsBatch(
  offerIds: string[],
  prisma: DbClient,
): Promise<Map<string, OfferRelationCounts>> {
  const result = new Map<string, OfferRelationCounts>();
  if (offerIds.length === 0) {
    return result;
  }

  const [bookingRequests, boosts, packageComponents] = await Promise.all([
    prisma.bookingRequest.groupBy({
      by: ["offerId"],
      where: { offerId: { in: offerIds } },
      _count: { _all: true },
    }),
    prisma.boost.groupBy({
      by: ["offerId"],
      where: { offerId: { in: offerIds } },
      _count: { _all: true },
    }),
    loadOfferPackageComponentCounts(offerIds, prisma),
  ]);

  const bookingByOffer = new Map(
    bookingRequests
      .filter((row): row is typeof row & { offerId: string } => row.offerId != null)
      .map((row) => [row.offerId, row._count._all]),
  );
  const boostsByOffer = new Map(
    boosts.map((row) => [row.offerId, row._count._all]),
  );

  for (const offerId of offerIds) {
    result.set(offerId, {
      bookingRequests: bookingByOffer.get(offerId) ?? 0,
      boosts: boostsByOffer.get(offerId) ?? 0,
      packageComponents: packageComponents.get(offerId) ?? 0,
    });
  }

  return result;
}

export async function getOffersDependencySummariesBatch(
  offerIds: string[],
  prisma: DbClient,
): Promise<Map<string, ContentDependencySummary>> {
  const countsByOffer = await loadOffersRelationCountsBatch(offerIds, prisma);
  const summaries = new Map<string, ContentDependencySummary>();

  for (const [offerId, counts] of countsByOffer) {
    summaries.set(
      offerId,
      buildContentDependencySummary(buildOfferDependencyItems(counts)),
    );
  }

  return summaries;
}

export async function loadActivityRelationCounts(
  activityId: string,
  prisma: DbClient,
): Promise<ActivityRelationCounts> {
  const batch = await loadActivitiesRelationCountsBatch([activityId], prisma);
  return (
    batch.get(activityId) ?? {
      bookingRequests: 0,
      planItems: 0,
    }
  );
}

export async function loadActivitiesRelationCountsBatch(
  activityIds: string[],
  prisma: DbClient,
): Promise<Map<string, ActivityRelationCounts>> {
  const result = new Map<string, ActivityRelationCounts>();
  if (activityIds.length === 0) {
    return result;
  }

  const [bookingRequests, planItems, boosts, promotions, ideas, journalLinks, directThreads, bookingReoffers, importedRecords, sessionHistory, feedbackReactions] = await Promise.all([
    prisma.bookingRequest.groupBy({
      by: ["activityId"],
      where: { activityId: { in: activityIds } },
      _count: { _all: true },
    }),
    prisma.planItem.groupBy({
      by: ["activityId"],
      where: { activityId: { in: activityIds } },
      _count: { _all: true },
    }),
    prisma.boost.groupBy({ by: ["activityId"], where: { activityId: { in: activityIds } }, _count: { _all: true } }),
    prisma.promotion.groupBy({ by: ["publicationId"], where: { publicationType: "EVENT", publicationId: { in: activityIds } }, _count: { _all: true } }),
    prisma.idea.groupBy({ by: ["activityId"], where: { activityId: { in: activityIds } }, _count: { _all: true } }),
    prisma.articleLinkedItem.groupBy({ by: ["activityId"], where: { activityId: { in: activityIds } }, _count: { _all: true } }),
    prisma.directThread.groupBy({ by: ["activityId"], where: { activityId: { in: activityIds } }, _count: { _all: true } }),
    prisma.bookingReoffer.groupBy({ by: ["activityId"], where: { activityId: { in: activityIds } }, _count: { _all: true } }),
    prisma.importedRecord.groupBy({ by: ["publishedActivityId"], where: { publishedActivityId: { in: activityIds } }, _count: { _all: true } }),
    prisma.activitySession.groupBy({
      by: ["activityId"],
      where: { activityId: { in: activityIds }, OR: [
        { allocations: { some: {} } },
        { bookingRequests: { some: {} } },
      ] },
      _count: { _all: true },
    }),
    prisma.feedbackReaction.groupBy({ by: ["targetId"], where: { targetType: "EVENT", targetId: { in: activityIds } }, _count: { _all: true } }),
  ]);
  const toCounts = <T>(rows: T[], key: (row: T) => string | null, count: (row: T) => number) =>
    new Map(rows.flatMap((row) => {
      const id = key(row);
      return id ? [[id, count(row)] as const] : [];
    }));
  const boostCounts = toCounts(boosts, r => r.activityId, r => r._count._all);
  const promotionCounts = toCounts(promotions, r => r.publicationId, r => r._count._all);
  const ideaCounts = toCounts(ideas, r => r.activityId, r => r._count._all);
  const journalCounts = toCounts(journalLinks, r => r.activityId, r => r._count._all);
  const threadCounts = toCounts(directThreads, r => r.activityId, r => r._count._all);
  const reofferCounts = toCounts(bookingReoffers, r => r.activityId, r => r._count._all);
  const importCounts = toCounts(importedRecords, r => r.publishedActivityId, r => r._count._all);
  const sessionCounts = toCounts(sessionHistory, r => r.activityId, r => r._count._all);
  const feedbackCounts = toCounts(feedbackReactions, r => r.targetId, r => r._count._all);

  const bookingByActivity = new Map(
    bookingRequests
      .filter(
        (row): row is typeof row & { activityId: string } =>
          row.activityId != null,
      )
      .map((row) => [row.activityId, row._count._all]),
  );
  const planItemsByActivity = new Map(
    planItems
      .filter(
        (row): row is typeof row & { activityId: string } =>
          row.activityId != null,
      )
      .map((row) => [row.activityId, row._count._all]),
  );

  for (const activityId of activityIds) {
    result.set(activityId, {
      bookingRequests: bookingByActivity.get(activityId) ?? 0,
      planItems: planItemsByActivity.get(activityId) ?? 0,
      boosts: boostCounts.get(activityId) ?? 0,
      promotions: promotionCounts.get(activityId) ?? 0,
      ideas: ideaCounts.get(activityId) ?? 0,
      journalLinks: journalCounts.get(activityId) ?? 0,
      directThreads: threadCounts.get(activityId) ?? 0,
      bookingReoffers: reofferCounts.get(activityId) ?? 0,
      importedRecords: importCounts.get(activityId) ?? 0,
      sessionHistory: sessionCounts.get(activityId) ?? 0,
      feedbackReactions: feedbackCounts.get(activityId) ?? 0,
    });
  }

  return result;
}

export async function getActivitiesDependencySummariesBatch(
  activityIds: string[],
  prisma: DbClient,
): Promise<Map<string, ContentDependencySummary>> {
  const countsByActivity = await loadActivitiesRelationCountsBatch(
    activityIds,
    prisma,
  );
  const summaries = new Map<string, ContentDependencySummary>();

  for (const [activityId, counts] of countsByActivity) {
    summaries.set(
      activityId,
      buildContentDependencySummary(buildActivityDependencyItems(counts)),
    );
  }

  return summaries;
}

export function deriveOfferDeletePreflight(params: {
  status: OfferStatus;
  archivedAt: Date | null;
  publishedAt?: Date | null;
  dependencySummary: ContentDependencySummary;
}) {
  const reasons: string[] = [];

  if (params.status !== OfferStatus.DRAFT) {
    reasons.push("statusNotDraft");
  }
  if (params.archivedAt) {
    reasons.push("archived");
  }
  if (params.publishedAt) {
    reasons.push("publishedHistory");
  }
  for (const item of blockingDependencyItems(params.dependencySummary)) {
    reasons.push(item.type);
  }

  const allowed = reasons.length === 0;

  return {
    allowed,
    reasons,
    message: allowed ? undefined : hardDeleteBlockMessage(reasons),
    dependencySummary: params.dependencySummary,
  };
}

export function deriveOfferArchivedDeletePreflight(params: {
  archivedAt: Date | null;
  dependencySummary: ContentDependencySummary;
}) {
  const reasons: string[] = [];

  if (!params.archivedAt) {
    reasons.push("notArchived");
  }
  for (const item of blockingDependencyItems(params.dependencySummary)) {
    reasons.push(item.type);
  }

  const allowed = reasons.length === 0;

  return {
    allowed,
    reasons,
    message: allowed ? undefined : hardDeleteBlockMessage(reasons),
    dependencySummary: params.dependencySummary,
  };
}

export function deriveActivityDeletePreflight(params: {
  status: ContentStatus;
  dependencySummary: ContentDependencySummary;
}) {
  const reasons: string[] = [];

  if (params.status !== ContentStatus.DRAFT) {
    reasons.push("statusNotDraft");
  }
  if (params.status === ContentStatus.ARCHIVED) {
    reasons.push("archived");
  }
  for (const item of blockingDependencyItems(params.dependencySummary)) {
    reasons.push(item.type);
  }

  const allowed = reasons.length === 0;

  return {
    allowed,
    reasons,
    message: allowed ? undefined : hardDeleteBlockMessage(reasons),
    dependencySummary: params.dependencySummary,
  };
}

export function deriveActivityArchivedDeletePreflight(params: {
  status: ContentStatus;
  dependencySummary: ContentDependencySummary;
}) {
  const reasons: string[] = [];

  if (params.status !== ContentStatus.ARCHIVED) {
    reasons.push("notArchived");
  }
  for (const item of blockingDependencyItems(params.dependencySummary)) {
    reasons.push(item.type);
  }

  const allowed = reasons.length === 0;

  return {
    allowed,
    reasons,
    message: allowed ? undefined : hardDeleteBlockMessage(reasons),
    dependencySummary: params.dependencySummary,
  };
}

export function deriveArticleDeletePreflight(params: {
  status: ContentStatus;
  publishedAt?: Date | null;
  dependencySummary?: ContentDependencySummary;
}) {
  const dependencySummary = params.dependencySummary ?? EMPTY_DEPENDENCY_SUMMARY;
  const reasons: string[] = [];

  if (params.status !== ContentStatus.DRAFT) {
    reasons.push("statusNotDraft");
  }
  if (params.status === ContentStatus.ARCHIVED) {
    reasons.push("archived");
  }
  if (params.publishedAt) {
    reasons.push("publishedHistory");
  }
  for (const item of blockingDependencyItems(dependencySummary)) {
    reasons.push(item.type);
  }

  const allowed = reasons.length === 0;

  return {
    allowed,
    reasons,
    message: allowed ? undefined : hardDeleteBlockMessage(reasons),
    dependencySummary,
  };
}

export function deriveArticleArchivedDeletePreflight(params: {
  status: ContentStatus;
  dependencySummary?: ContentDependencySummary;
}) {
  const dependencySummary = params.dependencySummary ?? EMPTY_DEPENDENCY_SUMMARY;
  const reasons: string[] = [];

  if (params.status !== ContentStatus.ARCHIVED) {
    reasons.push("notArchived");
  }
  for (const item of blockingDependencyItems(dependencySummary)) {
    reasons.push(item.type);
  }

  const allowed = reasons.length === 0;

  return {
    allowed,
    reasons,
    message: allowed ? undefined : hardDeleteBlockMessage(reasons),
    dependencySummary,
  };
}
