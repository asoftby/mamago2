import { Prisma, type PrismaClient } from "@prisma/client";
import { addDateKeyDays, startOfZonedDay } from "@/lib/stories/ranges";
import { EXCLUDED_ROLES_SQL_LIST, utcEventTimestampSql } from "@/server/services/analytics/canonicalAudience";
import { ANALYTICS_TIME_ZONE } from "@/server/services/analytics/metricDefinitions";

export const RETENTION_DAYS = [1, 7, 14, 30] as const;

/**
 * Возвращаемость зарегистрированных за минские дни `from`…`to`: из тех, чей N-й
 * день после регистрации попал в эти даты, у скольких в этот день было хоть одно
 * событие. Так цифры есть и для «Вчера», а не только спустя месяц.
 */
export async function getRetention(prisma: PrismaClient, from: string, to: string) {
  const oldest = startOfZonedDay(addDateKeyDays(from, -RETENTION_DAYS[RETENTION_DAYS.length - 1]!), ANALYTICS_TIME_ZONE);
  const newest = startOfZonedDay(to, ANALYTICS_TIME_ZONE);
  // Начало минского дня в UTC — в том же виде, в каком лежит createdAt.
  const dayStart = (day: Prisma.Sql) => Prisma.sql`(((${day})::timestamp AT TIME ZONE ${ANALYTICS_TIME_ZONE}) AT TIME ZONE 'UTC')`;

  const rows = await prisma.$queryRaw<{ n: number; total: bigint; back: bigint }[]>(Prisma.sql`
    WITH registered AS (
      SELECT id, (("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${ANALYTICS_TIME_ZONE})::date AS day
      FROM "User"
      WHERE "deletedAt" IS NULL AND role NOT IN (${EXCLUDED_ROLES_SQL_LIST})
        AND "createdAt" >= ${utcEventTimestampSql(oldest)} AND "createdAt" < ${utcEventTimestampSql(newest)}
    ),
    cohort AS (
      SELECT r.id, r.day + d.n AS due, d.n
      FROM registered r
      CROSS JOIN unnest(ARRAY[${Prisma.join([...RETENTION_DAYS])}]::int[]) AS d(n)
      WHERE r.day + d.n BETWEEN ${from}::date AND ${to}::date
    )
    SELECT c.n, count(*)::bigint AS total,
      count(*) FILTER (WHERE EXISTS (
        SELECT 1 FROM "UserEvent" e
        WHERE e."userId" = c.id
          AND e."createdAt" >= ${dayStart(Prisma.sql`c.due`)}
          AND e."createdAt" < ${dayStart(Prisma.sql`c.due + 1`)}
      ))::bigint AS back
    FROM cohort c
    GROUP BY c.n
  `);

  return RETENTION_DAYS.map((day) => {
    const row = rows.find((item) => Number(item.n) === day);
    return { day, total: Number(row?.total ?? 0), back: Number(row?.back ?? 0) };
  });
}
