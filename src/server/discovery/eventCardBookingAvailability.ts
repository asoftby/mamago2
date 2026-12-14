import { Prisma, ScheduleMode } from "@prisma/client";
import prisma from "@/lib/prisma";
import { getLocalDateKey, localWallClockToUtc } from "@/lib/date/localDateKey";
import { requestOnlyAllowsFreeDate } from "@/lib/event/requestOnlyBookingDates";
import { getActivityNotExpiredForPublicWhere } from "@/server/public/publicContentVisibility";
import { getConfiguredFutureSlotStarts, type EventCardCtaSource } from "@/lib/event/eventCardCta";

type Source = EventCardCtaSource & { id: string };
type LiveSession = { id: string; startsAt: Date; isSaleOpen: boolean | null; withdrawnAt: Date | null };

function configuredMinutes(sources: Source[], now: Date) {
  return [...new Map(sources.map(source => [source.id, source])).values()].flatMap(source =>
    getConfiguredFutureSlotStarts(source, now).map(start => ({ activityId: source.id, minute: start.toISOString() })),
  );
}

function matchingMinutes(minutes: ReturnType<typeof configuredMinutes>, now: Date) {
  return Prisma.sql`
    FROM jsonb_to_recordset(${JSON.stringify(minutes)}::jsonb) AS c("activityId" text, minute timestamp)
    JOIN "ActivitySession" s ON s."activityId" = c."activityId"
      AND s."startsAt" >= c.minute AND s."startsAt" < c.minute + interval '1 minute'
    WHERE s."startsAt" > (${now}::timestamptz AT TIME ZONE 'UTC')
      AND s."withdrawnAt" IS NULL AND s."isSaleOpen" IS DISTINCT FROM false`;
}

/** At most two batched queries, only for visible cards that need live
 * availability. REQUEST_ONLY uses the same expiry and open-day rules as POST.
 * No session history is returned to the application.
 */
export async function loadBookableEventCardIds(sources: Source[], now: Date): Promise<Set<string>> {
  const minutes = configuredMinutes(sources, now);
  const requestIds = [...new Set(sources.filter(source => source.bookingEnabled && source.businessId && source.bookingMode === "REQUEST_ONLY").map(source => source.id))];
  const cutoff = localWallClockToUtc(getLocalDateKey(now), "00:00");
  const [slots, requests] = await Promise.all([
    minutes.length ? prisma.$queryRaw<{ activityId: string }[]>(Prisma.sql`
      SELECT DISTINCT s."activityId" ${matchingMinutes(minutes, now)}`) : Promise.resolve([]),
    requestIds.length ? prisma.activity.findMany({
      where: {
        id: { in: requestIds }, bookingEnabled: true, bookingMode: "REQUEST_ONLY", businessId: { not: null },
        AND: [
          { OR: [getActivityNotExpiredForPublicWhere(cutoff), { sessions: { none: {} } }] },
          { OR: [
            { sessions: { some: { startsAt: { gt: now }, withdrawnAt: null, OR: [{ isSaleOpen: true }, { isSaleOpen: null }] } } },
            { scheduleMode: { in: Object.values(ScheduleMode).filter(mode => requestOnlyAllowsFreeDate(mode, 0)) } },
          ] },
        ],
      },
      select: { id: true },
    }) : Promise.resolve([]),
  ]);
  return new Set([...slots.map(row => row.activityId), ...requests.map(row => row.id)]);
}

/** Match before the cap so unrelated or withdrawn sessions cannot hide a valid slot. */
export async function loadMatchingEventCardSessions(source: Source, now: Date): Promise<LiveSession[]> {
  const minutes = configuredMinutes([source], now);
  if (!minutes.length) return [];
  return prisma.$queryRaw<LiveSession[]>(Prisma.sql`
    SELECT DISTINCT s.id, s."startsAt", s."isSaleOpen", s."withdrawnAt"
    ${matchingMinutes(minutes, now)} ORDER BY s."startsAt", s.id LIMIT 200`);
}
