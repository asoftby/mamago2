import { Prisma, type PrismaClient } from "@prisma/client";
import { stableJsonStringify } from "@/lib/json/stableJsonStringify";
import { isServerSavePerfEnabled } from "@/server/utils/requestPerf";
import { hasManagedSessionTicketLinks } from "@/lib/event/sessionTicketLinks";
import { extractScheduleOccurrences } from "@/lib/event/materializeScheduleSessions";
import { getLocalDateKey, localWallClockToUtc } from "@/lib/date/localDateKey";
import { formatHHMM } from "@/lib/formatters/date";

type EventActivitySessionsPrisma = {
  $executeRaw: PrismaClient["$executeRaw"];
  activitySession: Pick<
    PrismaClient["activitySession"],
    "createMany" | "findMany" | "updateMany"
  >;
};

// Bound the statement size even for long recurring schedules.
const SESSION_UPDATE_BATCH_SIZE = 250;

type SessionUpdate = { id: string; title: string | null; buyUrl?: string | null };

async function updateExistingSessions(
  prisma: EventActivitySessionsPrisma,
  activityId: string,
  updates: SessionUpdate[],
): Promise<void> {
  for (let offset = 0; offset < updates.length; offset += SESSION_UPDATE_BATCH_SIZE) {
    const batch = updates.slice(offset, offset + SESSION_UPDATE_BATCH_SIZE);
    // All values are bound parameters. A separate flag distinguishes an
    // inherited/legacy URL (preserve) from an explicit null (clear).
    const rows = Prisma.join(batch.map(({ id, title, buyUrl }) =>
      Prisma.sql`(${id}::text, ${title}::text, ${buyUrl !== undefined}::boolean, ${buyUrl ?? null}::text)`
    ));
    await prisma.$executeRaw(Prisma.sql`
      UPDATE "ActivitySession" AS session
      SET "title" = patch.title,
          "withdrawnAt" = NULL,
          "buyUrl" = CASE WHEN patch.set_url THEN patch.buy_url ELSE session."buyUrl" END
      FROM (VALUES ${rows}) AS patch(id, title, set_url, buy_url)
      WHERE session.id = patch.id
        AND session."activityId" = ${activityId}
        AND session.source IS NULL
    `);
  }
}

/**
 * Fingerprint of the exact ActivitySession occurrences driven by scheduleJson.
 * Recurrence and per-schedule-item times are already expanded by the canonical
 * materializer, so PATCH guards cannot silently treat a changed recurrence as
 * equivalent to the old base dates.
 */
export function eventSessionScheduleFingerprint(scheduleJson: unknown): string {
  // Schedule identity stays backward compatible: ticket metadata has a
  // separate comparison, because legacy rows may own URLs absent from JSON.
  const occurrences = extractScheduleOccurrences(scheduleJson).map(({ date, startTime, title }) => ({
    date, startTime, ...(title ? { title } : {}),
  }));
  return stableJsonStringify({ occurrences });
}

/**
 * Fingerprint ActivitySession instants as venue-local date+time occurrences.
 * The persisted Date is an absolute UTC instant; the schedule contract is a
 * Europe/Minsk wall clock, so ambient server timezone must never participate.
 */
export function eventSessionFingerprintFromStoredSessions(
  sessions: { startsAt: Date; title?: string | null; withdrawnAt?: Date | null }[],
): string {
  const occurrences = sessions
    .filter((session) => !session.withdrawnAt)
    .map((session) => ({
      date: getLocalDateKey(session.startsAt),
      startTime: formatHHMM(session.startsAt),
      ...(session.title ? { title: session.title } : {}),
    }))
    .sort((a, b) =>
      a.date === b.date ? a.startTime.localeCompare(b.startTime) : a.date.localeCompare(b.date),
    );

  return stableJsonStringify({ occurrences });
}

/** Compare managed URLs, preserving active sessions whose start has passed. */
export function eventSessionTicketLinksMatchSchedule(
  scheduleJson: unknown,
  sessions: readonly { startsAt: Date; buyUrl?: string | null; withdrawnAt?: Date | null }[],
  now: Date = new Date(),
): boolean {
  if (!hasManagedSessionTicketLinks(scheduleJson)) return true;
  const stored = new Map(sessions.filter((s) => !s.withdrawnAt).map((s) => [s.startsAt.getTime(), s.buyUrl ?? null]));
  const cutoff = now.getTime();
  return extractScheduleOccurrences(scheduleJson).every(({ date, startTime, buyUrl }) => {
    if (buyUrl === undefined) return true;
    const instant = localWallClockToUtc(date, startTime).getTime();
    const storedUrl = stored.get(instant);
    return storedUrl !== undefined && (instant <= cutoff || storedUrl === buyUrl);
  });
}

export async function activitySessionsMatchScheduleJson(
  input: {
    prisma: { activitySession: Pick<PrismaClient["activitySession"], "findMany"> };
    activityId: string;
    scheduleJson: unknown;
  },
): Promise<boolean> {
  const { prisma, activityId, scheduleJson } = input;
  const fromJson = eventSessionScheduleFingerprint(scheduleJson);
  const rows = await prisma.activitySession.findMany({
    where: { activityId, withdrawnAt: null },
    orderBy: { startsAt: "asc" },
    select: { startsAt: true, title: true, buyUrl: true },
  });
  return fromJson === eventSessionFingerprintFromStoredSessions(rows) && eventSessionTicketLinksMatchSchedule(scheduleJson, rows);
}

/**
 * Replaces ActivitySession rows from wizard scheduleJson.
 *
 * Every materialized occurrence carries its own date and start time. This is
 * required for recurring schedules and for multiple schedule blocks with
 * different times. Venue-local wall-clock values are converted explicitly to
 * UTC; ambient server timezone never participates.
 *
 * Refuses to run at all when the target Activity already has any
 * ActivitySession with a non-null `source` (import-created, e.g. ABWS). An
 * explicit manual-takeover action clears source/externalId first and stores a
 * PREFER_MANUAL override, after which this normal wizard resync is allowed.
 *
 * Keep stable IDs and ticket metadata for unchanged times. Retire every
 * removed session: a saved PlanItem or external ticket may have no booking FK.
 * Withdrawal is evidence of an unavailable occurrence, not a refund or transfer.

 */
export async function replaceActivitySessionsFromScheduleJson(
  input: {
    prisma: EventActivitySessionsPrisma;
    activityId: string;
    scheduleJson: unknown;
    now?: Date;
  },
): Promise<{ count: number; skipped: boolean }> {
  const { prisma, activityId, scheduleJson } = input;
  const now = input.now ?? new Date();
  const started = isServerSavePerfEnabled() ? performance.now() : 0;

  const existingSessions = await prisma.activitySession.findMany({
    where: { activityId },
    orderBy: [{ withdrawnAt: { sort: "asc", nulls: "first" } }, { createdAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      startsAt: true,
      source: true,
      title: true,
      buyUrl: true,
      withdrawnAt: true,
    },
  });
  const hasImportedSessions = existingSessions.some((s) => s.source != null);
  if (hasImportedSessions) {
    console.info("[event-sessions-sync] skipped — activity has imported sessions", {
      activityId,
      existingSessionsCount: existingSessions.length,
    });
    return { count: 0, skipped: true };
  }

  const desired = new Map(extractScheduleOccurrences(scheduleJson).map((occurrence) => {
    const startsAt = localWallClockToUtc(occurrence.date, occurrence.startTime);
    return [startsAt.getTime(), { startsAt, title: occurrence.title ?? null, buyUrl: occurrence.buyUrl }];
  }));
  const count = desired.size;
  const removedIds: string[] = [];
  const updates: SessionUpdate[] = [];
  for (const session of existingSessions) {
    const instant = session.startsAt.getTime();
    const target = desired.get(instant);
    if (!target) {
      if (!session.withdrawnAt) removedIds.push(session.id);
      continue;
    }
    desired.delete(instant);
    if (session.startsAt <= now && !session.withdrawnAt) continue;
    const linkChanged = target.buyUrl !== undefined && target.buyUrl !== (session.buyUrl ?? null);
    if (session.title !== target.title || session.withdrawnAt || linkChanged) {
      updates.push({ id: session.id, title: target.title, buyUrl: target.buyUrl });
    }
  }
  const deleteStarted = isServerSavePerfEnabled() ? performance.now() : 0;
  if (removedIds.length) {
    const where = { activityId, source: null, id: { in: removedIds } };
    await prisma.activitySession.updateMany({
      where: { ...where, withdrawnAt: null },
      data: { withdrawnAt: now },
    });
  }
  await updateExistingSessions(prisma, activityId, updates);
  const createStarted = isServerSavePerfEnabled() ? performance.now() : 0;
  if (desired.size) {
    await prisma.activitySession.createMany({
      data: [...desired.values()].map(({ startsAt, title, buyUrl }) => ({
        activityId,
        startsAt,
        ...(title ? { title } : {}),
        ...(buyUrl !== undefined ? { buyUrl } : {}),
      })),
    });
  }
  if (isServerSavePerfEnabled()) {
    console.info("[event-sessions-sync]", {
      activityId,
      sessionsCount: count,
      deleteMs: Math.round(createStarted - deleteStarted),
      createMs: Math.round(performance.now() - createStarted),
      totalMs: Math.round(performance.now() - started),
    });
  }
  return { count, skipped: false };
}
