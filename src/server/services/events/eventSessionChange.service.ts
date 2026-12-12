import "server-only";
import { sessionChangeScope } from "./eventSessionChangeRecipients";

import { Prisma, type PrismaClient } from "@prisma/client";
import { extractScheduleOccurrences } from "@/lib/event/materializeScheduleSessions";
import { localWallClockToUtc } from "@/lib/date/localDateKey";
import { captureEventBookingQuotaState, assertEventBookingQuotaAfterMutation } from "@/server/services/booking/eventBookingQuota.service";

type Action = { kind: "CANCEL" } | { kind: "TRANSFER"; newStartsAt: Date };
export type EventSessionChangeCommand = {
  activityId: string;
  businessId: string;
  actorUserId: string;
  sessionId: string;
  requestKey: string;
  expectedActivityUpdatedAt: Date;
  action: Action;
};

export class EventSessionChangeError extends Error {
  constructor(public readonly code: "FORBIDDEN" | "STALE" | "INVALID_CHANGE" | "KEY_REUSED" | "UNSUPPORTED") {
    super(code);
    this.name = "EventSessionChangeError";
  }
}

const MAX_SESSIONS = 1000;
const sessionSelect = { id: true, startsAt: true, source: true, withdrawnAt: true } as const;

function equalTimes(a: readonly number[], b: readonly number[]) {
  const right = [...b].sort((x, y) => x - y);
  return a.length === b.length && [...a].sort((x, y) => x - y).every((x, i) => x === right[i]);
}

/**
 * Internal transaction boundary, not a public route. The trusted schedule
 * callback must use the existing canonical schedule writer with this tx only.
 * Never call external services, indexers or notification transports in it.
 * The route adapter is responsible for normal post-commit projections and
 * cache invalidation. Do not retry a serialization failure with a new key.
 */
export async function executeEventSessionChange(
  db: PrismaClient,
  input: EventSessionChangeCommand,
  saveCanonicalSchedule: (tx: Prisma.TransactionClient) => Promise<void>,
) {
  const nextAt = input.action.kind === "TRANSFER" ? input.action.newStartsAt : null;
  if (!/^[A-Za-z0-9_-]{16,80}$/.test(input.requestKey)
    || !Number.isFinite(input.expectedActivityUpdatedAt.getTime())
    || (nextAt && !Number.isFinite(nextAt.getTime()))) {
    throw new EventSessionChangeError("INVALID_CHANGE");
  }

  return db.$transaction(async tx => {
    // Match canonical business membership policy for a partner action. No
    // implicit author/legacy-place-owner or staff bypass in this first adapter.
    const membership = await tx.businessMember.findFirst({
      where: {
        businessId: input.businessId, userId: input.actorUserId, isActive: true,
        role: { in: ["OWNER", "MANAGER"] },
        business: { operationalStatus: "ACTIVE" },
        user: { status: "ACTIVE", deletedAt: null },
      },
      select: { id: true },
    });
    if (!membership) throw new EventSessionChangeError("FORBIDDEN");
    // All occurrence writers must serialize through the same parent lock.
    await tx.$queryRaw`SELECT id FROM "Activity" WHERE id = ${input.activityId} AND "businessId" = ${input.businessId} FOR UPDATE`;
    const activity = await tx.activity.findFirst({
      where: { id: input.activityId, ...sessionChangeScope(input.businessId) },
      select: { updatedAt: true, status: true, scheduleMode: true },
    });
    if (!activity) throw new EventSessionChangeError("FORBIDDEN");

    const prior = await tx.eventSessionChange.findUnique({
      where: { activityId_requestKey: { activityId: input.activityId, requestKey: input.requestKey } },
    });
    if (prior) {
      if (prior.businessId !== input.businessId || prior.actorUserId !== input.actorUserId ||
          prior.oldSessionId !== input.sessionId || prior.kind !== input.action.kind ||
          (prior.newStartsAt?.getTime() ?? null) !== (nextAt?.getTime() ?? null)) {
        throw new EventSessionChangeError("KEY_REUSED");
      }
      return prior;
    }
    if (activity.updatedAt.getTime() !== input.expectedActivityUpdatedAt.getTime()) throw new EventSessionChangeError("STALE");
    if (activity.status !== "PUBLISHED" && activity.status !== "PENDING_UPDATE") throw new EventSessionChangeError("UNSUPPORTED");
    // Only materialized fixed-date schedules in the first explicit adapter.
    // Recurrence and imported schedules require their own canonical exception UI.
    if (activity.scheduleMode !== "ONE_TIME" && activity.scheduleMode !== "MULTI_DATE") throw new EventSessionChangeError("UNSUPPORTED");
    const before = await tx.activitySession.findMany({
      where: { activityId: input.activityId }, select: sessionSelect, take: MAX_SESSIONS + 1,
    });
    if (before.length > MAX_SESSIONS || before.some(row => row.source !== null)) throw new EventSessionChangeError("UNSUPPORTED");
    const original = before.find(row => row.id === input.sessionId && !row.withdrawnAt);
    const now = new Date();
    if (!original || original.startsAt <= now) throw new EventSessionChangeError("STALE");
    if (before.some(row => row.id !== original.id && !row.withdrawnAt && row.startsAt.getTime() === original.startsAt.getTime())) {
      throw new EventSessionChangeError("UNSUPPORTED");
    }
    // Never merge another session's participants or silently reactivate an old
    // withdrawn occurrence. A replacement must have its own new instant.
    if (nextAt && (nextAt <= now || before.some(row => row.startsAt.getTime() === nextAt.getTime()))) {
      throw new EventSessionChangeError("INVALID_CHANGE");
    }

    const quota = await captureEventBookingQuotaState(tx, input.activityId);
    // Preserve the exact old row even on the current legacy canonical writer.
    // The existing writer treats an already withdrawn missing row as history.
    const withdrawn = await tx.activitySession.updateMany({
      where: { id: original.id, activityId: input.activityId, source: null, withdrawnAt: null },
      data: { withdrawnAt: now },
    });
    if (withdrawn.count !== 1) throw new EventSessionChangeError("STALE");

    await saveCanonicalSchedule(tx);

    const after = await tx.activitySession.findMany({
      where: { activityId: input.activityId }, select: sessionSelect, take: MAX_SESSIONS + 1,
    });
    if (after.length > MAX_SESSIONS || after.some(row => row.source !== null)) throw new EventSessionChangeError("UNSUPPORTED");
    const retained = after.find(row => row.id === original.id);
    if (!retained?.withdrawnAt || retained.startsAt.getTime() !== original.startsAt.getTime()) {
      throw new EventSessionChangeError("INVALID_CHANGE");
    }
    const unaffected = before.filter(row => row.id !== original.id && !row.withdrawnAt);
    const afterActive = after.filter(row => !row.withdrawnAt);
    const replacement = nextAt ? afterActive.find(row => row.startsAt.getTime() === nextAt.getTime()) : null;
    if ((nextAt && (!replacement || before.some(row => row.id === replacement.id))) ||
        afterActive.length !== unaffected.length + (nextAt ? 1 : 0) ||
        unaffected.some(row => !afterActive.some(current => current.id === row.id && current.startsAt.getTime() === row.startsAt.getTime()))) {
      throw new EventSessionChangeError("INVALID_CHANGE");
    }
    // Ensure the next editor resync cannot resurrect the old occurrence.
    const saved = await tx.activity.findFirst({
      where: { id: input.activityId, ...sessionChangeScope(input.businessId) },
      select: { scheduleJson: true, scheduleMode: true },
    });
    if (!saved || saved.scheduleMode !== activity.scheduleMode) throw new EventSessionChangeError("INVALID_CHANGE");
    const declared = extractScheduleOccurrences(saved.scheduleJson).map(row => localWallClockToUtc(row.date, row.startTime).getTime());
    if (!equalTimes(declared, afterActive.map(row => row.startsAt.getTime()))) throw new EventSessionChangeError("INVALID_CHANGE");
    await assertEventBookingQuotaAfterMutation(tx, input.activityId, quota);

    // Journal and schedule commit or roll back together. No plan, booking,
    // ticket/refund or transport side effects before customer consent.
    return tx.eventSessionChange.create({ data: {
      activityId: input.activityId, businessId: input.businessId, actorUserId: input.actorUserId,
      requestKey: input.requestKey, kind: input.action.kind, oldSessionId: original.id,
      oldStartsAt: original.startsAt, oldWithdrawnAt: retained.withdrawnAt, newSessionId: replacement?.id ?? null, newStartsAt: nextAt,
    } });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}
