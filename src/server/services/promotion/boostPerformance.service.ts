import { AnalyticsEntityType, UserEventType } from "@prisma/client";
import { PUBLICATION_METRIC_EVENT_TYPES, addPublicationMetricCount, emptyPublicationMetricCounts } from "@/lib/business/publicationMetricCounts";
import prisma from "@/lib/prisma";

export type PromotionPeriodMetrics = {
  views: number;
  opens: number;
  saves: number;
  planAdds: number;
  ctaClicks: number;
};

export type PromotionPeriodComparison = {
  viewsMultiplier: number | null;
  planAddsPercentChange: number | null;
};

export type PromotionPeriod = {
  id: string;
  activityId: string | null;
  offerId: string | null;
  startAt: Date;
  endAt: Date;
  measuredUntil: Date;
  durationMs: number;
  elapsedMs: number;
  isActive: boolean;
  metrics: PromotionPeriodMetrics;
  baselineMetrics: PromotionPeriodMetrics;
  comparison: PromotionPeriodComparison;
};

export type ActivityPromotionPerformance = {
  periods: PromotionPeriod[];
  latestPeriod: PromotionPeriod | null;
  isPromoted: boolean;
};

const TRACKED_EVENT_TYPES: UserEventType[] = [...PUBLICATION_METRIC_EVENT_TYPES];

function emptyMetrics(): PromotionPeriodMetrics {
  return { views: 0, opens: 0, saves: 0, planAdds: 0, ctaClicks: 0 };
}

async function getPublicationMetricsForRange(params: {
  entityType: AnalyticsEntityType;
  entityId: string;
  start: Date;
  end: Date;
}): Promise<PromotionPeriodMetrics> {
  if (params.end <= params.start) return emptyMetrics();

  const rows = await prisma.userEvent.groupBy({
    by: ["eventType"],
    where: {
      entityType: params.entityType,
      entityId: params.entityId,
      eventType: { in: TRACKED_EVENT_TYPES },
      createdAt: { gte: params.start, lt: params.end },
    },
    _count: { _all: true },
  });

  const metrics = emptyMetrics();
  for (const row of rows) {
    const count = row._count._all;
    const counts = emptyPublicationMetricCounts();
    addPublicationMetricCount(counts, row.eventType, count);
    metrics.views += counts.impressions;
    metrics.opens += counts.opens;
    metrics.saves += counts.saves;
    metrics.planAdds += counts.planAdds;
    metrics.ctaClicks += counts.ctaClicks;
  }

  return metrics;
}

function percentChange(value: number, baseline: number): number | null {
  if (baseline <= 0) return null;
  return ((value - baseline) / baseline) * 100;
}

function multiplier(value: number, baseline: number): number | null {
  if (baseline <= 0) return null;
  return value / baseline;
}

/**
 * Returns each persisted Boost as its own promotion period. Metrics are counted
 * from timestamped UserEvent rows, while the comparison window has the same
 * duration immediately preceding the period. This is a comparison, not causal
 * attribution.
 */
export async function getPromotionPerformanceByActivityIds(
  activityIds: string[],
  now = new Date(),
): Promise<Map<string, ActivityPromotionPerformance>> {
  const uniqueActivityIds = [...new Set(activityIds)];
  if (uniqueActivityIds.length === 0) return new Map();

  const boosts = await prisma.boost.findMany({
    where: {
      activityId: { in: uniqueActivityIds },
      startAt: { lte: now },
    },
    select: {
      id: true,
      activityId: true,
      startAt: true,
      endAt: true,
    },
    orderBy: [{ startAt: "desc" }, { createdAt: "desc" }],
  });

  const periods = await buildPromotionPeriods(boosts.map(boost=>({...boost,offerId:null})), now);

  const result = new Map<string, ActivityPromotionPerformance>();
  for (const activityId of uniqueActivityIds) {
    const activityPeriods = periods.filter((period) => period.activityId === activityId);
    result.set(activityId, {
      periods: activityPeriods,
      latestPeriod: activityPeriods[0] ?? null,
      isPromoted: activityPeriods.some((period) => period.isActive),
    });
  }

  return result;
}


async function buildPromotionPeriods(boosts: Array<{id:string;activityId:string|null;offerId:string|null;startAt:Date;endAt:Date}>, now: Date): Promise<PromotionPeriod[]> {
  return Promise.all(boosts.flatMap(boost => {
    const entityId = boost.activityId ?? boost.offerId;
    if (!entityId) return [];
    const entityType = boost.activityId ? AnalyticsEntityType.EVENT : AnalyticsEntityType.OFFER;
    const measuredUntil = boost.endAt > now ? now : boost.endAt;
    const elapsedMs = Math.max(measuredUntil.getTime() - boost.startAt.getTime(), 0);
    const baselineStart = new Date(boost.startAt.getTime() - elapsedMs);
    return [Promise.all([
      getPublicationMetricsForRange({entityType, entityId, start:boost.startAt,end:measuredUntil}),
      getPublicationMetricsForRange({entityType, entityId, start:baselineStart,end:boost.startAt}),
    ]).then(([metrics, baselineMetrics]) => ({
      ...boost, measuredUntil, elapsedMs,
      durationMs: Math.max(boost.endAt.getTime() - boost.startAt.getTime(), 0),
      isActive: boost.startAt <= now && boost.endAt > now,
      metrics, baselineMetrics,
      comparison: { viewsMultiplier: multiplier(metrics.views, baselineMetrics.views), planAddsPercentChange: percentChange(metrics.planAdds, baselineMetrics.planAdds) },
    }))];
  }));
}

/** Ownership must be verified by the caller; Boost history is additionally scoped to the current business. */
export async function getPublicationPromotionPeriods(params:{entityType:"EVENT"|"OFFER";entityId:string;businessId:string;now?:Date}) {
  const now = params.now ?? new Date();
  const boosts = await prisma.boost.findMany({
    where: { businessId:params.businessId, startAt:{lte:now}, ...(params.entityType === "EVENT" ? {activityId:params.entityId} : {offerId:params.entityId}) },
    select:{id:true,activityId:true,offerId:true,startAt:true,endAt:true},
    orderBy:[{startAt:"desc"},{createdAt:"desc"}],
  });
  return buildPromotionPeriods(boosts,now);
}
