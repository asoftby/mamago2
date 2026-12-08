import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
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

/** One batched query for visible slot-booking cards, no history/session fan-out. */
export async function loadBookableEventCardIds(sources: Source[], now: Date): Promise<Set<string>> {
  const minutes = configuredMinutes(sources, now);
  if (!minutes.length) return new Set();
  const rows = await prisma.$queryRaw<{ activityId: string }[]>(Prisma.sql`
    SELECT DISTINCT s."activityId" ${matchingMinutes(minutes, now)}`);
  return new Set(rows.map(row => row.activityId));
}

/** Match before the cap so unrelated or withdrawn sessions cannot hide a valid slot. */
export async function loadMatchingEventCardSessions(source: Source, now: Date): Promise<LiveSession[]> {
  const minutes = configuredMinutes([source], now);
  if (!minutes.length) return [];
  return prisma.$queryRaw<LiveSession[]>(Prisma.sql`
    SELECT DISTINCT s.id, s."startsAt", s."isSaleOpen", s."withdrawnAt"
    ${matchingMinutes(minutes, now)} ORDER BY s."startsAt", s.id LIMIT 200`);
}
