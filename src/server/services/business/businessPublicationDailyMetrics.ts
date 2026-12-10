import { Prisma, type AnalyticsEntityType } from "@prisma/client";
import prisma from "@/lib/prisma";
import { resolveInternalTrafficExclusion, internalTrafficExclusionSql, utcEventTimestampSql, type InternalTrafficExclusion } from "@/server/services/analytics/canonicalAudience";
import { addPublicationMetricCount, emptyPublicationMetricCounts, PUBLICATION_METRIC_EVENT_TYPES } from "@/lib/business/publicationMetricCounts";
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
      AND ${internalTrafficExclusionSql(exclusion)}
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
