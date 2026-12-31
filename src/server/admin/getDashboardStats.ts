import { Prisma } from "@prisma/client";
import { unstable_cache } from "next/cache";
import { chartStep } from "@/lib/admin/dashboardPeriod";
import prisma from "@/lib/prisma";
import { getRetention } from "@/server/admin/getRetention";
import { addDateKeyDays, startOfZonedDay } from "@/lib/stories/ranges";
import { analyticsDayKeys } from "@/server/services/analytics/analyticsDateRange";
import {
  AUDIENCE_EXCLUDED_ROLES,
  computeCanonicalAudience,
  internalTrafficExclusionSql,
  resolveInternalTrafficExclusion,
  utcEventTimestampSql,
} from "@/server/services/analytics/canonicalAudience";
import { ANALYTICS_TIME_ZONE } from "@/server/services/analytics/metricDefinitions";
import { countPlanningActiveUsers } from "@/server/services/analytics/planningActivity";

const BUCKET_FORMAT = { hour: "HH24", day: "YYYY-MM-DD", month: "YYYY-MM" } as const;

/**
 * Цифры главной админки за минские дни `from`…`to`: прямо из базы, без ожидания
 * снимка мониторинга. Определения аудитории и планирования — те же, что в «Аналитике».
 */
async function loadDashboardStats(from: string, to: string) {
  const now = new Date();
  const start = startOfZonedDay(from, ANALYTICS_TIME_ZONE);
  const dayAfter = startOfZonedDay(addDateKeyDays(to, 1), ANALYTICS_TIME_ZONE);
  const end = dayAfter < now ? dayAfter : now;
  const step = chartStep(from, to);
  const exclusion = await resolveInternalTrafficExclusion(prisma, start, end);

  // «Накоплено» — всё созданное к концу периода, прибавка — созданное внутри него.
  const upTo = { createdAt: { lt: end } };
  const inside = { createdAt: { gte: start, lt: end } };
  const people = { deletedAt: null, role: { notIn: [...AUDIENCE_EXCLUDED_ROLES] } };
  const published = { status: { in: ["PUBLISHED" as const, "PENDING_UPDATE" as const] } };
  const event = { type: "EVENT" as const, ...published };

  const [trafficRows, audience, planning,
    users, newUsers, families, newFamilies, businesses, newBusinesses, events, newEvents,
    places, newPlaces, planItems, newPlanItems, requests, newRequests, retention] = await Promise.all([
    prisma.$queryRaw<{ bucket: string; c: bigint }[]>(Prisma.sql`
      SELECT to_char((e."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${ANALYTICS_TIME_ZONE}, ${BUCKET_FORMAT[step]}) AS bucket, count(*)::bigint AS c
      FROM "UserEvent" e
      WHERE e."eventType" = 'PAGE_VIEW'
        AND e."createdAt" >= ${utcEventTimestampSql(start)} AND e."createdAt" < ${utcEventTimestampSql(end)}
        AND (e."sessionId" IS NOT NULL OR e."userId" IS NOT NULL)
        AND ${internalTrafficExclusionSql(exclusion, "e")}
      GROUP BY 1
    `),
    computeCanonicalAudience(prisma, start, end),
    countPlanningActiveUsers(prisma, start, end),
    prisma.user.count({ where: { ...people, ...upTo } }),
    prisma.user.count({ where: { ...people, ...inside } }),
    prisma.family.count({ where: upTo }),
    prisma.family.count({ where: inside }),
    prisma.business.count({ where: upTo }),
    prisma.business.count({ where: inside }),
    prisma.activity.count({ where: { ...event, ...upTo } }),
    prisma.activity.count({ where: { ...event, ...inside } }),
    prisma.place.count({ where: { ...published, ...upTo } }),
    prisma.place.count({ where: { ...published, ...inside } }),
    prisma.planItem.count({ where: upTo }),
    prisma.planItem.count({ where: inside }),
    prisma.bookingRequest.count({ where: upTo }),
    prisma.bookingRequest.count({ where: inside }),
    getRetention(prisma, from, to),
  ]);

  const views = new Map(trafficRows.map((row) => [row.bucket, Number(row.c)]));
  const days = analyticsDayKeys(start, new Date(end.getTime() - 1), 366);
  const buckets = step === "day" ? days
    : step === "month" ? [...new Set(days.map((day) => day.slice(0, 7)))]
    // Часы идут до текущего, будущих не рисуем. В Минске нет перехода на летнее время.
    : Array.from({ length: Math.max(1, Math.ceil((end.getTime() - start.getTime()) / 3_600_000)) },
        (_, hour) => String(hour).padStart(2, "0"));

  return {
    key: [
      { label: "Посетители", value: audience.visitors },
      { label: "Просмотры страниц", value: audience.pageViews },
      { label: "Новые пользователи", value: newUsers },
      { label: "Планировали", value: planning },
      { label: "Новые бизнесы", value: newBusinesses },
      { label: "Заявки на запись", value: newRequests },
    ],
    retention,
    step,
    traffic: buckets.map((bucket) => ({ bucket, views: views.get(bucket) ?? 0 })),
    totals: [
      { label: "Пользователи", value: users, added: newUsers },
      { label: "Семьи", value: families, added: newFamilies },
      { label: "Бизнесы", value: businesses, added: newBusinesses },
      { label: "События опубликованы", value: events, added: newEvents },
      { label: "Места опубликованы", value: places, added: newPlaces },
      { label: "Дела в планах", value: planItems, added: newPlanItems },
      { label: "Заявки на запись", value: requests, added: newRequests },
    ],
  };
}

export type DashboardStats = Awaited<ReturnType<typeof loadDashboardStats>>;

/** Один расчёт на всех для каждого периода раз в 10 минут: открытие страницы базу не нагружает. */
export const getDashboardStats = unstable_cache(loadDashboardStats, ["admin-dashboard-stats"], { revalidate: 600 });
