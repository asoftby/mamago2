import { AnalyticsEntityType, BillingTransactionType, Prisma } from "@prisma/client";
import { PUBLICATION_METRIC_EVENT_TYPES, addPublicationMetricCount, emptyPublicationMetricCounts } from "@/lib/business/publicationMetricCounts";
import { businessPublicationDayRange } from "@/lib/business/publicationAnalyticsRange";
import prisma from "@/lib/prisma";
import { loadDeletedEventAnalyticsRows, mergeEventAnalyticsRows } from "./deletedEventAnalytics";
import { analyticsActivityOwnerWhere, analyticsPlaceOwnerWhere } from "./businessAnalyticsAccess";
import { resolveInternalTrafficExclusion, internalTrafficExclusionSql, utcEventTimestampSql } from "@/server/services/analytics/canonicalAudience";
import { contactClicksOnlySql } from "@/server/services/analytics/contactClicks";
import { getUserInbox } from "@/server/notifications/notification.service";
import { getBusinessBillingSummary } from "@/server/services/billing/billingBusiness.service";
import { getPromotionOverviewData } from "@/server/services/promotion/promotion.service";

type MetricMap = Record<
  string,
  {
    views: number;
    opens: number;
    saves: number;
    planAdds: number;
    ctaClicks: number;
  }
>;

function emptyMetrics(): MetricMap[string] {
  return {
    views: 0,
    opens: 0,
    saves: 0,
    planAdds: 0,
    ctaClicks: 0,
  };
}

function monthStart(): Date {
  const start = new Date();
  start.setDate(1);
  start.setHours(0, 0, 0, 0);
  return start;
}

export type DashboardPeriod = "today" | "yesterday" | "week" | "month" | "quarter";

export function getPeriodRange(period: DashboardPeriod): { from: Date; to: Date } {
  const { start, end } = businessPublicationDayRange(period);
  return { from: start, to: end };
}

export async function getPerformanceMetricsByEntity(params: {
  events: Array<{ id: string; title: string; updatedAt: Date; status: string }>;
  offers: Array<{ id: string; title: string; updatedAt: Date; status: string }>;
  /** Optional — Place is not shown on the Dashboard's Top-5, but is a real, naturally-owned publication type for Business Analytics. */
  places?: Array<{ id: string; title: string; updatedAt: Date; status: string }>;
  /** Optional — Dashboard's Top-5 stays all-time (unchanged); Business Analytics passes this to match the selected period. */
  dateRange?: { start: Date; end: Date };
}) {
  const eventIds = params.events.map((item) => item.id);
  const offerIds = params.offers.map((item) => item.id);
  const placeIds = (params.places ?? []).map((item) => item.id);

  if (eventIds.length === 0 && offerIds.length === 0 && placeIds.length === 0) {
    return new Map<string, MetricMap[string]>();
  }

  const exclusion = params.dateRange ? await resolveInternalTrafficExclusion(prisma, params.dateRange.start, params.dateRange.end) : null;
  const entities = [
    ...eventIds.map((id) => Prisma.sql`(${AnalyticsEntityType.EVENT}::text, ${id}::text)`),
    ...offerIds.map((id) => Prisma.sql`(${AnalyticsEntityType.OFFER}::text, ${id}::text)`),
    ...placeIds.map((id) => Prisma.sql`(${AnalyticsEntityType.PLACE}::text, ${id}::text)`),
  ];
  const period = params.dateRange
    ? Prisma.sql`e."createdAt" >= ${utcEventTimestampSql(params.dateRange.start)} AND e."createdAt" <= ${utcEventTimestampSql(params.dateRange.end)}`
    : Prisma.sql`TRUE`;
  const rows = await prisma.$queryRaw<Array<{ entityType: string; entityId: string; eventType: string; count: bigint }>>`
    SELECT e."entityType"::text AS "entityType", e."entityId" AS "entityId", e."eventType"::text AS "eventType", COUNT(*) AS count
    FROM "UserEvent" e
    WHERE (e."entityType"::text, e."entityId") IN (${Prisma.join(entities)})
      AND e."eventType"::text IN (${Prisma.join([...PUBLICATION_METRIC_EVENT_TYPES])})
      AND ${period}
      AND ${exclusion ? internalTrafficExclusionSql(exclusion) : Prisma.sql`TRUE`}
      AND ${contactClicksOnlySql}
    GROUP BY 1, 2, 3
  `;

  const metrics = new Map<string, MetricMap[string]>();

  for (const row of rows) {
    const key = `${row.entityType}:${row.entityId}`;
    const current = metrics.get(key) ?? emptyMetrics();
    const count = Number(row.count);

    const counts = emptyPublicationMetricCounts();
    addPublicationMetricCount(counts, row.eventType, count);
    current.views += counts.impressions;
    current.opens += counts.opens;
    current.saves += counts.saves;
    current.planAdds += counts.planAdds;
    current.ctaClicks += counts.ctaClicks;

    metrics.set(key, current);
  }

  return metrics;
}

export async function getBusinessWorkspaceData(params: {
  userId: string;
  businessId: string;
  period?: DashboardPeriod;
  dateRange?: { start: Date; end: Date };
}) {
  const period = params.period ?? "week";
  const presetRange = getPeriodRange(period);
  const periodFrom = params.dateRange?.start ?? presetRange.from;
  const periodTo = params.dateRange?.end ?? presetRange.to;
  const currentMonthStart = monthStart();

  const [billingSummary, places, events, placeOffers, promotionSummary, deletedEvents] = await Promise.all([
    getBusinessBillingSummary(params.businessId),
    prisma.place.findMany({
      where: {
        archivedAt: null,
        OR: [{ ownerBusinessId: params.businessId }, { createdByUserId: params.userId }],
      },
      select: {
        id: true,
        title: true,
        slug: true,
        status: true,
        updatedAt: true,
      },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.activity.findMany({
      where: {
        ...analyticsActivityOwnerWhere(params.userId, params.businessId),
        type: "EVENT",
      },
      select: {
        id: true,
        title: true,
        slug: true,
        updatedAt: true,
        status: true,
        placeId: true,
      },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.offer.findMany({
      where: {
        archivedAt: null,
        OR: [
          { place: { OR: [{ ownerBusinessId: params.businessId }, { createdByUserId: params.userId }] } },
          { placeId: null, ownerBusinessId: params.businessId },
        ],
      },
      select: {
        id: true,
        title: true,
        slug: true,
        updatedAt: true,
        status: true,
        placeId: true,
      },
      orderBy: { updatedAt: "desc" },
    }),
    getPromotionOverviewData(params.businessId),
    loadDeletedEventAnalyticsRows(params.businessId),
  ]);

  const metricsByEntity = await getPerformanceMetricsByEntity({
    events: mergeEventAnalyticsRows<{ id: string; title: string; updatedAt: Date; status: string }>(events, deletedEvents),
    offers: placeOffers,
    dateRange: { start: periodFrom, end: periodTo },
  });

  const linkedPublicationsByPlace = new Map<
    string,
    { events: number; offers: number }
  >();

  for (const place of places) {
    linkedPublicationsByPlace.set(place.id, { events: 0, offers: 0 });
  }

  for (const event of events) {
    if (!event.placeId) continue;
    const current = linkedPublicationsByPlace.get(event.placeId);
    if (current) current.events += 1;
  }

  for (const offer of placeOffers) {
    if (!offer.placeId) continue;
    const current = linkedPublicationsByPlace.get(offer.placeId);
    if (current) current.offers += 1;
  }

  const transactionWindow = billingSummary?.account.id
    ? await prisma.billingTransaction.findMany({
        where: {
          billingAccountId: billingSummary.account.id,
          occurredAt: { gte: currentMonthStart },
          status: "SUCCEEDED",
        },
        select: {
          id: true,
          amount: true,
          type: true,
          referenceType: true,
          referenceId: true,
          description: true,
          occurredAt: true,
        },
        orderBy: { occurredAt: "desc" },
      })
    : [];

  const periodAdvertisingCharges = billingSummary?.account.id
    ? await prisma.billingTransaction.groupBy({
        by: ["type"],
        where: {
          billingAccountId: billingSummary.account.id,
          occurredAt: { gte: periodFrom, lte: periodTo },
          status: "SUCCEEDED",
          affectsAdvertisingDeposit: true,
          amount: { lt: 0 },
        },
        _sum: { amount: true },
        _count: { _all: true },
      })
    : [];

  const periodSpend = periodAdvertisingCharges.reduce(
    (sum, charge) => sum.minus(charge._sum.amount ?? 0),
    new Prisma.Decimal(0),
  ).toNumber();
  const periodLeadCount = periodAdvertisingCharges.find(
    (charge) => charge.type === BillingTransactionType.LEAD_CHARGE,
  )?._count._all ?? 0;

  // Never derive pending bookings from notification delivery: an in-app/Telegram
  // outage must not hide actual customer requests on the business dashboard.
  const newBookingCount = await prisma.bookingRequest.count({
    where: {
      businessId: params.businessId,
      kind: "STANDARD",
      status: "NEW",
    },
  });

  // Dashboard is a strict preview of the same canonical business inbox feed.
  const inboxPreviewRows = await getUserInbox(params.userId, {
    stream: "business",
    limit: 3,
    options: { accessibleSurfaces: ["BUSINESS"] },
  });
  const inboxPreview = inboxPreviewRows.map(({ id, title, type, createdAt, seenAt }) => ({
    id, title, type, createdAt, seenAt,
  }));

  const spend = billingSummary?.monthSpent ?? 0;
  const leadCharges = transactionWindow.filter(
    (tx) => tx.type === BillingTransactionType.LEAD_CHARGE
  );
  const leadCount = leadCharges.length;

  const topPublications = [
    ...events.map((item) => ({
      id: item.id,
      title: item.title,
      updatedAt: item.updatedAt,
      status: item.status,
      type: "event" as const,
      metrics:
        metricsByEntity.get(`${AnalyticsEntityType.EVENT}:${item.id}`) ??
        emptyMetrics(),
    })),
    ...placeOffers.map((item) => ({
      id: item.id,
      title: item.title,
      updatedAt: item.updatedAt,
      status: item.status,
      type: "offer" as const,
      metrics:
        metricsByEntity.get(`${AnalyticsEntityType.OFFER}:${item.id}`) ??
        emptyMetrics(),
    })),
  ]
    .sort((a, b) => {
      if (b.metrics.ctaClicks !== a.metrics.ctaClicks) {
        return b.metrics.ctaClicks - a.metrics.ctaClicks;
      }
      if (b.metrics.planAdds !== a.metrics.planAdds) {
        return b.metrics.planAdds - a.metrics.planAdds;
      }
      if (b.metrics.saves !== a.metrics.saves) {
        return b.metrics.saves - a.metrics.saves;
      }
      return b.metrics.views - a.metrics.views;
    })
    .slice(0, 5);

  const totalPlanAdds = [...metricsByEntity.values()].reduce(
    (sum, metrics) => sum + metrics.planAdds,
    0
  );
  const totalCtaClicks = [...metricsByEntity.values()].reduce(
    (sum, metrics) => sum + metrics.ctaClicks,
    0
  );

  const recommendedActions: string[] = [];

  if (placeOffers.length === 0) {
    recommendedActions.push("У вас пока нет активных offers. Добавьте хотя бы одно предложение, чтобы монетизировать существующий спрос.");
  }

  if (events.length === 0) {
    recommendedActions.push("События помогают регулярно возвращать аудиторию. Запланируйте первое событие, чтобы получить повторный спрос.");
  }

  if (places.some((place) => {
    const linked = linkedPublicationsByPlace.get(place.id);
    return linked ? linked.events + linked.offers === 0 : false;
  })) {
    recommendedActions.push("У части places нет связанных publications. Свяжите место с событием или offer, чтобы оно начало приносить спрос.");
  }

  if (
    topPublications.some(
      (item) => item.metrics.planAdds > 0 && item.metrics.ctaClicks === 0
    )
  ) {
    recommendedActions.push("Некоторые публикации уже получают сохранения, но не приводят к обращению. Попробуйте продвинуть их или усилить CTA.");
  }

  if (recommendedActions.length === 0) {
    recommendedActions.push("Кабинет собран так, чтобы вы быстро понимали, что уже работает. Следующий шаг — сравнить лучшие publications и направить бюджет в те, что дают сохранения и лиды.");
  }

  return {
    spend,
    leadCount,
    periodSpend,
    periodLeadCount,
    newBookingCount,
    inboxPreview,
    promotionSpend: promotionSummary.totalSpend,
    promotionLeadCount: promotionSummary.totalLeads,
    promotionSaveCount: promotionSummary.totalSaveToPlan,
    activePromotionCount: promotionSummary.activeCount,
    totalPlanAdds,
    totalCtaClicks,
    costPerSave: promotionSummary.costPerSave,
    costPerLead: promotionSummary.costPerLead,
    topPublications,
    recommendations: recommendedActions,
    places,
    events,
    offers: placeOffers,
    linkedPublicationsByPlace,
    metricsByEntity,
    promotionSummary,
    billingSummary,
    recentTransactions: transactionWindow.slice(0, 8),
  };
}

export type BusinessPublicationRow = {
  entityType: "EVENT" | "OFFER" | "PLACE";
  entityId: string;
  title: string;
  status: string;
  metrics: MetricMap[string];
};

/**
 * Full list of a business's own publications with real aggregate metrics —
 * Task 3 Business Analytics MVP (`/business/analytics`). Uses the same
 * read-only ownership predicates as the detail API; includes archived rows.
 * Reuses the same
 * `getPerformanceMetricsByEntity` aggregation — not a parallel pipeline.
 * Unlike the Dashboard's Top-5 preview, this returns the full list, not a
 * top-N slice.
 */
export async function getBusinessPublicationsPerformance(params: {
  userId: string;
  businessId: string;
  dateRange?: { start: Date; end: Date };
}): Promise<BusinessPublicationRow[]> {
  const [liveEvents, offers, places, deletedEvents] = await Promise.all([
    prisma.activity.findMany({
      where: {
        ...analyticsActivityOwnerWhere(params.userId, params.businessId),
        type: "EVENT",
      },
      select: { id: true, title: true, updatedAt: true, status: true },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.offer.findMany({
      where: {
        OR: [
          { place: analyticsPlaceOwnerWhere(params.userId, params.businessId) },
          { placeId: null, ownerBusinessId: params.businessId },
        ],
      },
      select: { id: true, title: true, updatedAt: true, status: true, archivedAt: true },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.place.findMany({
      where: {
        ...analyticsPlaceOwnerWhere(params.userId, params.businessId),
      },
      select: { id: true, title: true, updatedAt: true, status: true, archivedAt: true },
      orderBy: { updatedAt: "desc" },
    }),
    loadDeletedEventAnalyticsRows(params.businessId),
  ]);
  const events = mergeEventAnalyticsRows<{ id: string; title: string; updatedAt: Date; status: string }>(liveEvents, deletedEvents);

  const metricsByEntity = await getPerformanceMetricsByEntity({
    events,
    offers,
    places,
    dateRange: params.dateRange,
  });

  const toRow = (
    entityType: BusinessPublicationRow["entityType"],
    item: { id: string; title: string; status: string; archivedAt?: Date | null },
  ): BusinessPublicationRow => ({
    entityType,
    entityId: item.id,
    title: item.title,
    status: item.archivedAt ? "ARCHIVED" : item.status,
    metrics: metricsByEntity.get(`${entityType}:${item.id}`) ?? emptyMetrics(),
  });

  return [
    ...events.map((e) => toRow("EVENT", e)),
    ...offers.map((o) => toRow("OFFER", o)),
    ...places.map((p) => toRow("PLACE", p)),
  ].sort((a, b) => b.metrics.ctaClicks - a.metrics.ctaClicks || b.metrics.opens - a.metrics.opens);
}
