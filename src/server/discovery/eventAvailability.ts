import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { DEFAULT_TZ } from "@/server/geo/geoConstants";
import type { EventAvailability } from "./eventTemporalRanking";

/** One indexed, parameterized aggregation for the candidate pool; no session
 * history is transferred to the application. Card display limits and filters
 * must not affect the remaining-days count or actual last occurrence.
 */
export async function loadEventAvailability(
  activityIds: string[],
  now: Date,
  rankStart: Date,
  rankEnd?: Date,
): Promise<Map<string, EventAvailability>> {
  if (activityIds.length === 0) return new Map();
  const endFilter = rankEnd
    ? Prisma.sql`AND s."startsAt" < (${rankEnd.toISOString()}::timestamptz AT TIME ZONE 'UTC')`
    : Prisma.empty;
  const rows = await prisma.$queryRaw<Array<EventAvailability & { activityId: string }>>`
    SELECT s."activityId",
      COUNT(DISTINCT ((s."startsAt" AT TIME ZONE 'UTC') AT TIME ZONE ${DEFAULT_TZ})::date)::int AS "remainingDays",
      MAX(s."startsAt") AS "lastOccurrenceAt",
      MIN(s."startsAt") FILTER (
        WHERE s."startsAt" >= (${rankStart.toISOString()}::timestamptz AT TIME ZONE 'UTC')
        ${endFilter}
      ) AS "nextOccurrenceAt"
    FROM "ActivitySession" s
    WHERE s."activityId" IN (${Prisma.join(activityIds)})
      AND s."withdrawnAt" IS NULL
      AND s."startsAt" >= (${now.toISOString()}::timestamptz AT TIME ZONE 'UTC')
    GROUP BY s."activityId"
  `;
  return new Map(rows.map(({ activityId, ...availability }) => [activityId, availability]));
}
