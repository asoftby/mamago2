import { Prisma, type AnalyticsEntityType } from "@prisma/client";
import prisma from "@/lib/prisma";
import { resolveInternalTrafficExclusion, internalTrafficExclusionSql, utcEventTimestampSql, type InternalTrafficExclusion } from "@/server/services/analytics/canonicalAudience";
import { addPublicationMetricCount, emptyPublicationMetricCounts, PUBLICATION_METRIC_EVENT_TYPES } from "@/lib/business/publicationMetricCounts";
import { contactClicksOnlySql } from "@/server/services/analytics/contactClicks";
import { labelForCtaTargetAction } from "@/lib/analytics/ctaTargetActionLabels";
import { minskDateKey, parseMinskDay } from "@/lib/business/publicationAnalyticsRange";

/** Caller must verify ownership before querying. UTC timestamp column, Minsk civil-day buckets. */
export async function getBusinessPublicationDailyMetrics(entityType: AnalyticsEntityType, entityId: string, range: {start: Date; end: Date}, sharedExclusion?: InternalTrafficExclusion) {
  const exclusion = sharedExclusion ?? await resolveInternalTrafficExclusion(prisma, range.start, range.end);
  const rows = await prisma.$queryRaw<Array<{day: string; eventType: string; count: bigint}>>`
    SELECT to_char("createdAt" + interval '3 hours', 'YYYY-MM-DD') AS day, "eventType", COUNT(*) AS count
    FROM "UserEvent" e
    WHERE "entityType" = ${entityType}::"AnalyticsEntityType" AND "entityId" = ${entityId}
      AND "createdAt" >= ${utcEventTimestampSql(range.start)} AND "createdAt" <= ${utcEventTimestampSql(range.end)}
      AND "eventType" IN (${Prisma.join(PUBLICATION_METRIC_EVENT_TYPES.map(type => Prisma.sql`${type}::"UserEventType"`))})
      AND ${internalTrafficExclusionSql(exclusion)} AND ${contactClicksOnlySql}
    GROUP BY 1, 2 ORDER BY 1
  `;
  const days = new Map<string, ReturnType<typeof emptyPublicationMetricCounts>>();
  for (let t = parseMinskDay(minskDateKey(range.start))!.getTime(); t <= range.end.getTime(); t += 86400000) {
    days.set(minskDateKey(new Date(t)), emptyPublicationMetricCounts());
  }
  for (const row of rows) {
    const metrics = days.get(row.day);
    if (metrics) addPublicationMetricCount(metrics, row.eventType, Number(row.count));
  }
  return Array.from(days, ([day, metrics]) => ({ day, ...metrics }));
}

/** Что именно нажимали, по каждой публикации. Владение проверяет вызывающий. */
export async function getBusinessCtaBreakdown(publications: Array<{ entityType: AnalyticsEntityType; entityId: string }>, range: {start: Date; end: Date}) {
  if (!publications.length) return [];
  const exclusion = await resolveInternalTrafficExclusion(prisma, range.start, range.end);
  const rows = await prisma.$queryRaw<Array<{entityType: string; entityId: string; action: string; count: bigint}>>`
    SELECT e."entityType"::text AS "entityType", e."entityId" AS "entityId", COALESCE(meta->>'targetAction', '') AS action, COUNT(*) AS count
    FROM "UserEvent" e
    WHERE "eventType" = 'CTA_CLICK'
      AND ("entityType"::text, "entityId") IN (${Prisma.join(publications.map(p => Prisma.sql`(${p.entityType}::text, ${p.entityId}::text)`))})
      AND "createdAt" >= ${utcEventTimestampSql(range.start)} AND "createdAt" <= ${utcEventTimestampSql(range.end)}
      AND ${internalTrafficExclusionSql(exclusion)} AND ${contactClicksOnlySql}
    GROUP BY 1, 2, 3
  `;
  return rows.map(row => ({ ...row, label: labelForCtaTargetAction(row.action), count: Number(row.count) }));
}
