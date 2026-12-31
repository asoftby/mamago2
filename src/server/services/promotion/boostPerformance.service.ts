import { AnalyticsEntityType, Prisma } from "@prisma/client";
import { PUBLICATION_METRIC_EVENT_TYPES, isContactCtaAction, addPublicationMetricCount, emptyPublicationMetricCounts } from "@/lib/business/publicationMetricCounts";
import prisma from "@/lib/prisma";
import { labelForCtaTargetAction } from "@/lib/analytics/ctaTargetActionLabels";
import type { PublicationCtaBreakdownRow } from "@/lib/analytics/analyticsContentPerformanceTypes";
import { EXCLUDED_ROLES_SQL_LIST, utcEventTimestampSql } from "../analytics/canonicalAudience";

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
  /** Заявки и действия по кнопкам за тот же период и за равный период до него. */
  requests: number;
  baselineRequests: number;
  actions: PublicationCtaBreakdownRow[];
  baselineActions: PublicationCtaBreakdownRow[];
  comparison: PromotionPeriodComparison;
};

export const PROMOTION_HISTORY_PAGE_SIZE = 10;
export type PromotionHistoryCursor = { startAt: Date; id: string };
export type PromotionHistoryPage = { periods: PromotionPeriod[]; nextCursor: string | null; pageSize: number };

type BoostPeriod = { id: string; activityId: string | null; offerId: string | null; startAt: Date; endAt: Date };

function emptyMetrics(): PromotionPeriodMetrics {
  return { views: 0, opens: 0, saves: 0, planAdds: 0, ctaClicks: 0 };
}

export function parsePromotionHistoryCursor(value: string): PromotionHistoryCursor | null {
  if (value.length > 200) return null;
  const [stamp, id, extra] = value.split("|");
  if (!stamp || !id || extra !== undefined || !/^[a-zA-Z0-9_-]{1,128}$/.test(id)) return null;
  const startAt = new Date(stamp);
  return Number.isFinite(startAt.getTime()) && startAt.toISOString() === stamp ? { startAt, id } : null;
}

function percentChange(value: number, baseline: number): number | null {
  if (baseline <= 0) return null;
  return ((value - baseline) / baseline) * 100;
}

function multiplier(value: number, baseline: number): number | null {
  if (baseline <= 0) return null;
  return value / baseline;
}

/** Event list needs only the live countdown, never full historical statistics.
 * One grouped read; output is bounded by the requested activity IDs.
 */
export async function getActiveBoostEndByActivityIds(activityIds: string[], now = new Date()): Promise<Map<string, Date>> {
  if (activityIds.length === 0) return new Map();
  const rows = await prisma.boost.groupBy({
    by: ["activityId"],
    where: { activityId: { in: [...new Set(activityIds)] }, startAt: { lte: now }, endAt: { gt: now } },
    _max: { endAt: true },
  });
  return new Map(rows.flatMap(row => row.activityId && row._max.endAt ? [[row.activityId, row._max.endAt] as const] : []));
}

/** One range aggregate (events and booking requests) for a bounded page, including overlapping periods.
 * Each Boost has its own equal-length preceding baseline; comparisons are not causal.
 */
export async function buildPromotionPeriods(boosts: BoostPeriod[], entityType: AnalyticsEntityType, entityId: string, now: Date): Promise<PromotionPeriod[]> {
  const periods = boosts.map(boost => {
    const measuredUntil = boost.endAt > now ? now : boost.endAt;
    const elapsedMs = Math.max(measuredUntil.getTime() - boost.startAt.getTime(), 0);
    return {
      ...boost, measuredUntil, elapsedMs,
      baselineStart: new Date(boost.startAt.getTime() - elapsedMs),
      durationMs: Math.max(boost.endAt.getTime() - boost.startAt.getTime(), 0),
      isActive: boost.startAt <= now && boost.endAt > now,
      metrics: emptyMetrics(), baselineMetrics: emptyMetrics(),
      requests: 0, baselineRequests: 0,
      actions: [] as PublicationCtaBreakdownRow[], baselineActions: [] as PublicationCtaBreakdownRow[],
    };
  });
  if (periods.length === 0) return [];
  const windows = Prisma.join(periods.map(p => Prisma.sql`(${p.id}::text, ${utcEventTimestampSql(p.baselineStart)}, ${utcEventTimestampSql(p.startAt)}, ${utcEventTimestampSql(p.measuredUntil)})`));
  const publication = entityType === "EVENT" ? Prisma.sql`b."activityId"` : Prisma.sql`b."offerId"`;
  // Заявки идут тем же запросом: строка с eventType = 'BOOKING'.
  const rows = await prisma.$queryRaw<Array<{ id: string; eventType: string; action: string; during: bigint; before: bigint }>>(Prisma.sql`
    WITH windows(id, baseline_start, start_at, end_at) AS (VALUES ${windows}),
    tainted_sessions AS (
      SELECT DISTINCT w.id, e."sessionId"
      FROM windows w
      JOIN "User" u ON u.role IN (${EXCLUDED_ROLES_SQL_LIST})
      JOIN "UserEvent" e ON e."userId" = u.id
        AND e."createdAt" >= w.baseline_start AND e."createdAt" < w.end_at
      WHERE e."sessionId" IS NOT NULL
    )
    SELECT w.id, e."eventType"::text AS "eventType",
      CASE WHEN e."eventType" = 'CTA_CLICK' THEN COALESCE(e.meta->>'targetAction', '') ELSE '' END AS "action",
      COUNT(*) FILTER (WHERE e."createdAt" >= w.start_at) AS "during",
      COUNT(*) FILTER (WHERE e."createdAt" < w.start_at) AS "before"
    FROM windows w
    JOIN "UserEvent" e ON e."entityType" = ${entityType}::"AnalyticsEntityType" AND e."entityId" = ${entityId}
      AND e."createdAt" >= w.baseline_start AND e."createdAt" < w.end_at
      AND e."eventType" IN (${Prisma.join(PUBLICATION_METRIC_EVENT_TYPES.map(type => Prisma.sql`${type}::"UserEventType"`))})
    LEFT JOIN "User" u ON u.id = e."userId"
    LEFT JOIN tainted_sessions t ON t.id = w.id AND t."sessionId" = e."sessionId"
    WHERE (u.role IS NULL OR u.role NOT IN (${EXCLUDED_ROLES_SQL_LIST}))
      AND t."sessionId" IS NULL
    GROUP BY w.id, e."eventType", "action"
    UNION ALL
    SELECT w.id, 'BOOKING', '',
      COUNT(*) FILTER (WHERE b."createdAt" >= w.start_at),
      COUNT(*) FILTER (WHERE b."createdAt" < w.start_at)
    FROM windows w
    JOIN "BookingRequest" b ON ${publication} = ${entityId}
      AND b."publicationType"::text = ${entityType} AND b."source" IS NULL
      AND b."createdAt" >= w.baseline_start AND b."createdAt" < w.end_at
    GROUP BY w.id
  `);
  const byId = new Map(periods.map(p => [p.id, p]));
  for (const row of rows) {
    const p = byId.get(row.id);
    if (!p) continue;
    if (row.eventType === "CTA_CLICK" && !isContactCtaAction(row.action)) continue;
    if (row.eventType === "BOOKING") {
      p.requests = Number(row.during);
      p.baselineRequests = Number(row.before);
      continue;
    }
    for (const [metrics, actions, count] of [[p.metrics, p.actions, row.during], [p.baselineMetrics, p.baselineActions, row.before]] as const) {
      if (row.action && Number(count) > 0) actions.push({ action: row.action, label: labelForCtaTargetAction(row.action), count: Number(count) });
      const counts = emptyPublicationMetricCounts();
      addPublicationMetricCount(counts, row.eventType, Number(count));
      metrics.views += counts.impressions;
      metrics.opens += counts.opens;
      metrics.saves += counts.saves;
      metrics.planAdds += counts.planAdds;
      metrics.ctaClicks += counts.ctaClicks;
    }
  }
  return periods.map(({ baselineStart: _baselineStart, ...p }) => ({
    ...p,
    comparison: { viewsMultiplier: multiplier(p.metrics.views, p.baselineMetrics.views), planAddsPercentChange: percentChange(p.metrics.planAdds, p.baselineMetrics.planAdds) },
  }));
}

/** Caller verifies ownership; history is additionally scoped to the current business.
 * Stable keyset pagination: at most 11 Boost rows + one bounded aggregate per request.
 */
export async function getPublicationPromotionPeriods(params: { entityType: "EVENT" | "OFFER"; entityId: string; businessId: string; now?: Date; cursor?: PromotionHistoryCursor }): Promise<PromotionHistoryPage> {
  const now = params.now ?? new Date();
  const cursor = params.cursor;
  const boosts = await prisma.boost.findMany({
    where: { businessId: params.businessId, startAt: { lte: now },
      ...(params.entityType === "EVENT" ? { activityId: params.entityId } : { offerId: params.entityId }),
      ...(cursor ? { OR: [{ startAt: { lt: cursor.startAt } }, { startAt: cursor.startAt, id: { lt: cursor.id } }] } : {}),
    },
    select: { id: true, activityId: true, offerId: true, startAt: true, endAt: true },
    orderBy: [{ startAt: "desc" }, { id: "desc" }],
    take: PROMOTION_HISTORY_PAGE_SIZE + 1,
  });
  const page = boosts.slice(0, PROMOTION_HISTORY_PAGE_SIZE);
  const last = page.at(-1);
  return {
    periods: await buildPromotionPeriods(page, params.entityType, params.entityId, now),
    pageSize: PROMOTION_HISTORY_PAGE_SIZE,
    nextCursor: boosts.length > PROMOTION_HISTORY_PAGE_SIZE && last ? `${last.startAt.toISOString()}|${last.id}` : null,
  };
}
