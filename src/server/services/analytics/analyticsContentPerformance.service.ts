import { addPublicationMetricCount, emptyPublicationMetricCounts, publicationRates } from "@/lib/business/publicationMetricCounts";
import { Prisma, type AnalyticsEntityType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { AnalyticsOverviewFilters } from "@/lib/analytics/adminOverviewTypes";
import type {
  AnalyticsContentPerformanceResult,
  ContentPerformanceComparisonRow,
  ContentPerformanceEntityRow,
  PublicationAnalyticsDetail,
  PublicationCtaBreakdownRow,
} from "@/lib/analytics/analyticsContentPerformanceTypes";
import { analyticsEventWhereSql, loadAllEntityTitles, loadAnalyticsScope } from "@/server/services/analytics/analyticsQueryHelpers";
import { resolveAnalyticsDateRange, resolveCityIdFromSlug } from "@/server/services/analytics/analyticsDateRange";
import { resolveInternalTrafficExclusion, internalTrafficExclusionWhere, internalTrafficExclusionSql, utcEventTimestampSql, type InternalTrafficExclusion } from "@/server/services/analytics/canonicalAudience";
import { labelForCtaTargetAction } from "@/lib/analytics/ctaTargetActionLabels";
import { contactClicksOnlySql } from "./contactClicks";

type Counts = { views: number; opens: number; saves: number; plan_adds: number; cta_clicks: number };
type PageRow = Counts & { entity_type: string; entity_id: string; vertical: string | null; city_id: string | null; city_name: string | null };
type Comparison = Counts & { key: string };
type QueryResult = {
  total: bigint;
  rows: PageRow[];
  by_type: Comparison[];
  by_vertical: Comparison[];
};

const toNum = (b: bigint | undefined) => Number(b ?? BigInt(0));
const rate = (n: number, d: number) => d > 0 ? n / d : null;

// Whitelisted SQL fragments only; never interpolate an arbitrary request sort expression.
const sortExpressions: Record<string, Prisma.Sql> = {
  views: Prisma.sql`a.views`,
  opens: Prisma.sql`a.opens`,
  saves: Prisma.sql`a.saves`,
  planAdds: Prisma.sql`a.plan_adds`,
  ctaClicks: Prisma.sql`a.cta_clicks`,
  openRate: Prisma.sql`a.opens::numeric / NULLIF(a.views, 0)`,
  saveRate: Prisma.sql`a.saves::numeric / NULLIF(a.opens, 0)`,
  planRate: Prisma.sql`a.plan_adds::numeric / NULLIF(a.saves, 0)`,
  clickRateVsOpens: Prisma.sql`a.cta_clicks::numeric / NULLIF(a.opens, 0)`,
  clickRateVsPlans: Prisma.sql`a.cta_clicks::numeric / NULLIF(a.plan_adds, 0)`,
  title: Prisma.sql`LOWER(COALESCE(act.title, pl.title, off.title, rt.title, art.title, a.entity_type || ' ' || LEFT(a.entity_id, 8) || '…'))`,
};

function comparison(r: Comparison): ContentPerformanceComparisonRow {
  return {
    key: r.key, label: r.key, views: r.views, opens: r.opens, saves: r.saves,
    planAdds: r.plan_adds, ctaClicks: r.cta_clicks,
    saveRate: rate(r.saves, r.opens), planRate: rate(r.plan_adds, r.saves),
    clickRateVsOpens: rate(r.cta_clicks, r.opens),
  };
}

function rowToEntity(r: PageRow, titles: Map<string, string>): ContentPerformanceEntityRow {
  return {
    entityType: r.entity_type, entityId: r.entity_id,
    title: titles.get(r.entity_type + ":" + r.entity_id) ?? r.entity_type + " " + r.entity_id.slice(0, 8) + "…",
    vertical: r.vertical, cityId: r.city_id, cityName: r.city_name,
    views: r.views, opens: r.opens, saves: r.saves, planAdds: r.plan_adds, ctaClicks: r.cta_clicks,
    openRate: rate(r.opens, r.views), saveRate: rate(r.saves, r.opens),
    planRate: rate(r.plan_adds, r.saves), clickRateVsOpens: rate(r.cta_clicks, r.opens),
    clickRateVsPlans: rate(r.cta_clicks, r.plan_adds),
  };
}

export async function getAnalyticsContentPerformance(
  filters: AnalyticsOverviewFilters,
  opts: { page?: number; pageSize?: number; sortKey?: string; sortDir?: "asc" | "desc" } = {},
): Promise<AnalyticsContentPerformanceResult> {
  const page = Math.min(10_000_000, Math.max(1, Math.trunc(opts.page ?? 1) || 1));
  const pageSize = Math.min(100, Math.max(5, Math.trunc(opts.pageSize ?? 25) || 25));
  const sortKey = opts.sortKey && Object.hasOwn(sortExpressions, opts.sortKey) ? opts.sortKey : "views";
  const sortDir = opts.sortDir === "asc" ? "asc" : "desc";
  const { start, end, cityId, allowed, exclusion } = await loadAnalyticsScope(filters);
  const range = { start: start.toISOString(), end: end.toISOString() };
  const empty: AnalyticsContentPerformanceResult = { range, page, pageSize, sortKey, sortDir, performanceTable: [], performanceTotal: 0, entityTypeComparison: [], verticalComparison: [] };
  if (allowed?.size === 0 || (filters.city.trim() && !cityId)) return empty;
  const wsql = analyticsEventWhereSql(start, end, filters, cityId, allowed, exclusion);
  const direction = sortDir === "asc" ? Prisma.sql`ASC NULLS LAST` : Prisma.sql`DESC NULLS LAST`;
  const titleJoins = sortKey === "title" ? Prisma.sql`
    LEFT JOIN "Activity" act ON a.entity_type = 'EVENT' AND act.id = a.entity_id
    LEFT JOIN "Place" pl ON a.entity_type = 'PLACE' AND pl.id = a.entity_id
    LEFT JOIN "Offer" off ON a.entity_type = 'OFFER' AND off.id = a.entity_id
    LEFT JOIN "Route" rt ON a.entity_type = 'ROUTE' AND rt.id = a.entity_id
    LEFT JOIN "Article" art ON a.entity_type = 'ARTICLE' AND art.id = a.entity_id
  ` : Prisma.empty;

  // Aggregate only the five canonical publication actions. GROUPING SETS obtains
  // both breakdowns in one scan; page rows and total share a database snapshot.
  // Action-only publications are included; PAGE_VIEW alone is not an impression.
  const [result] = await prisma.$queryRaw<QueryResult[]>`
    WITH grouped AS MATERIALIZED (
      SELECT e."entityType"::text AS entity_type, e."entityId" AS entity_id,
        e."vertical"::text AS vertical, GROUPING(e."entityType") AS vertical_group,
        COUNT(*) FILTER (WHERE e."eventType" = 'CARD_VIEW') AS views,
        COUNT(*) FILTER (WHERE e."eventType" = 'DETAIL_OPEN') AS opens,
        COUNT(*) FILTER (WHERE e."eventType" = 'SAVE') AS saves,
        COUNT(*) FILTER (WHERE e."eventType" = 'PLAN_ADD') AS plan_adds,
        COUNT(*) FILTER (WHERE e."eventType" = 'CTA_CLICK') AS cta_clicks
      FROM "UserEvent" e
      WHERE ${wsql} AND ${contactClicksOnlySql}
        AND e."entityType" IS NOT NULL AND e."entityId" IS NOT NULL
        AND e."eventType" IN ('CARD_VIEW', 'DETAIL_OPEN', 'SAVE', 'PLAN_ADD', 'CTA_CLICK')
      GROUP BY GROUPING SETS ((e."entityType", e."entityId"), (e."vertical"))
    ), entities AS MATERIALIZED (
      SELECT * FROM grouped WHERE vertical_group = 0
    ), page_rows AS MATERIALIZED (
      SELECT a.*, ${sortExpressions[sortKey]} AS sort_value
      FROM entities a
      ${titleJoins}
      ORDER BY sort_value ${direction}, a.entity_type, a.entity_id
      LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}
    ), hydrated AS (
      SELECT p.entity_type, p.entity_id, p.views, p.opens, p.saves, p.plan_adds, p.cta_clicks,
        p.sort_value, m.vertical, m.city_id, c.name AS city_name
      FROM page_rows p
      LEFT JOIN LATERAL (
        SELECT e."vertical"::text AS vertical, e."cityId" AS city_id
        FROM "UserEvent" e
        WHERE ${wsql} AND e."entityType" = p.entity_type::"AnalyticsEntityType" AND e."entityId" = p.entity_id
        ORDER BY e."createdAt" DESC, e.id DESC LIMIT 1
      ) m ON TRUE
      LEFT JOIN "City" c ON c.id = m.city_id
    ), by_type AS (
      SELECT entity_type AS key, SUM(views) AS views, SUM(opens) AS opens,
        SUM(saves) AS saves, SUM(plan_adds) AS plan_adds, SUM(cta_clicks) AS cta_clicks
      FROM entities GROUP BY entity_type
    )
    SELECT (SELECT COUNT(*) FROM entities) AS total,
      COALESCE((SELECT jsonb_agg(to_jsonb(h) - 'sort_value' ORDER BY sort_value ${direction}, entity_type, entity_id) FROM hydrated h), '[]'::jsonb) AS rows,
      COALESCE((SELECT jsonb_agg(b ORDER BY views DESC, key) FROM by_type b), '[]'::jsonb) AS by_type,
      COALESCE((SELECT jsonb_agg(jsonb_build_object('key', vertical, 'views', views, 'opens', opens, 'saves', saves, 'plan_adds', plan_adds, 'cta_clicks', cta_clicks) ORDER BY views DESC, vertical)
        FROM grouped WHERE vertical_group = 1 AND vertical IS NOT NULL), '[]'::jsonb) AS by_vertical
  `;
  if (!result) return empty;
  const titles = await loadAllEntityTitles(result.rows.map(r => ({ entityType: r.entity_type, entityId: r.entity_id })));
  return {
    range, page, pageSize, sortKey, sortDir,
    performanceTable: result.rows.map(r => rowToEntity(r, titles)),
    performanceTotal: Number(result.total),
    entityTypeComparison: result.by_type.map(comparison),
    verticalComparison: result.by_vertical.map(comparison),
  };
}

/**
 * Per-publication drill-down (Task 3 MVP follow-up). Bounded aggregate query
 * scoped to one entityType+entityId, reusing the same UserEvent pipeline —
 * not a new analytics system. Respects the caller's dateRange/city filter
 * (the same period selected in Content Performance), not segment/childAgeBand
 * (not meaningful when already looking at one specific publication).
 * Returns aggregate counts only — never individual UserEvent rows, no
 * userId/sessionId/IP/UA in the result shape.
 */
export async function getPublicationAnalyticsDetail(params: {
  entityType: AnalyticsEntityType;
  entityId: string;
  filters: Pick<AnalyticsOverviewFilters, "dateRange" | "city">;
  /** Optional ownership-checked business reporting window; admin path unchanged. */
  rangeOverride?: { start: Date; end: Date };
  exclusion?: InternalTrafficExclusion;
}): Promise<PublicationAnalyticsDetail> {
  const { entityType, entityId } = params;
  const { start, end } = params.rangeOverride ?? resolveAnalyticsDateRange(params.filters.dateRange);
  const cityId = await resolveCityIdFromSlug(params.filters.city);
  const exclusion = params.exclusion ?? await resolveInternalTrafficExclusion(prisma, start, end);

  const baseWhere: Prisma.UserEventWhereInput = {
    ...internalTrafficExclusionWhere(exclusion),
    entityType,
    entityId,
    createdAt: { gte: start, lte: end },
    ...(cityId ? { cityId } : {}),
  };

  const [countRows, ctaRows, titles, latestEvent] = await Promise.all([
    prisma.userEvent.groupBy({
      by: ["eventType"],
      where: baseWhere,
      _count: { _all: true },
    }),
    prisma.$queryRaw<Array<{ action: string; cnt: bigint }>>`
      SELECT COALESCE(meta->>'targetAction', '') AS action, COUNT(*)::bigint AS cnt
      FROM "UserEvent" e
      WHERE "entityType" = ${entityType}::"AnalyticsEntityType"
        AND "entityId" = ${entityId}
        AND "eventType" = 'CTA_CLICK'
        AND "createdAt" >= ${utcEventTimestampSql(start)}
        AND "createdAt" <= ${utcEventTimestampSql(end)}
        ${cityId ? Prisma.sql`AND "cityId" = ${cityId}` : Prisma.empty}
        AND ${internalTrafficExclusionSql(exclusion)} AND ${contactClicksOnlySql}
      GROUP BY action
      ORDER BY cnt DESC
    `,
    loadAllEntityTitles([{ entityType, entityId }]),
    prisma.userEvent.findFirst({
      where: baseWhere,
      orderBy: { createdAt: "desc" },
      select: { vertical: true, cityId: true },
    }),
  ]);

  const metrics = emptyPublicationMetricCounts();
  for (const r of countRows) addPublicationMetricCount(metrics, r.eventType, r._count._all);
  // Нажатия — ровно сумма расшифровки ниже.
  metrics.ctaClicks = ctaRows.reduce((sum, r) => sum + toNum(r.cnt), 0);

  const cityName = latestEvent?.cityId
    ? ((await prisma.city.findUnique({
        where: { id: latestEvent.cityId },
        select: { name: true },
      }))?.name ?? null)
    : null;

  const ctaBreakdown: PublicationCtaBreakdownRow[] = ctaRows
    .map((r) => {
      const action = r.action ? r.action : null;
      return {
        action,
        label: labelForCtaTargetAction(action),
        count: toNum(r.cnt),
      };
    })
    .sort((a, b) => b.count - a.count);

  const key = `${entityType}:${entityId}`;
  const title = titles.get(key) ?? `${entityType} ${entityId.slice(0, 8)}…`;

  return {
    entityType,
    entityId,
    title,
    vertical: latestEvent?.vertical ?? null,
    cityName,
    range: { start: start.toISOString(), end: end.toISOString() },
    metrics,
    rates: publicationRates(metrics),
    ctaBreakdown,
  };
}
