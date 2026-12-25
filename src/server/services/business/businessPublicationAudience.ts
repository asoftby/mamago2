import type { AnalyticsEntityType } from "@prisma/client";
import prisma from "@/lib/prisma";
import { internalTrafficExclusionSql, resolveInternalTrafficExclusion, utcEventTimestampSql } from "../analytics/canonicalAudience";

const DAY_MS = 86_400_000;

/**
 * Сколько разных людей открыли страницу и сколько открытий было в прошлый такой же период.
 * Вызывать только после проверки владения.
 */
export async function getPublicationAudience(entityType: AnalyticsEntityType, entityId: string, range: { start: Date; end: Date }) {
  const shift = Math.ceil((range.end.getTime() - range.start.getTime()) / DAY_MS) * DAY_MS;
  const previous = { start: new Date(range.start.getTime() - shift), end: new Date(range.end.getTime() - shift) };
  const exclusion = await resolveInternalTrafficExclusion(prisma, previous.start, range.end);
  const [row] = await prisma.$queryRaw<Array<{ visitors: number; previousOpens: number }>>`
    SELECT
      COUNT(DISTINCT COALESCE(e."userId", e."anonymousId", e."sessionId"))
        FILTER (WHERE e."createdAt" >= ${utcEventTimestampSql(range.start)})::int AS visitors,
      COUNT(*) FILTER (WHERE e."createdAt" <= ${utcEventTimestampSql(previous.end)})::int AS "previousOpens"
    FROM "UserEvent" e
    WHERE e."entityType" = ${entityType}::"AnalyticsEntityType" AND e."entityId" = ${entityId}
      AND e."eventType" = 'DETAIL_OPEN'
      AND e."createdAt" >= ${utcEventTimestampSql(previous.start)} AND e."createdAt" <= ${utcEventTimestampSql(range.end)}
      AND ${internalTrafficExclusionSql(exclusion)}
  `;
  return row ?? { visitors: 0, previousOpens: 0 };
}
export type PublicationAudience = Awaited<ReturnType<typeof getPublicationAudience>>;
