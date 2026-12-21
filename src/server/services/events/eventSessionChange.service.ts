import "server-only";
import { sessionChangeScope } from "./eventSessionChangeRecipients";

import { Prisma, type PrismaClient } from "@prisma/client";
import { replaceActivitySessionsFromScheduleJson } from "@/lib/business/syncEventActivitySessions";
import { expandScheduleItemDates } from "@/lib/event/expandScheduleItemDates";
import { formatHHMM } from "@/lib/formatters/date";
import { extractScheduleOccurrences } from "@/lib/event/materializeScheduleSessions";
import { getLocalDateKey, localWallClockToUtc } from "@/lib/date/localDateKey";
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
const sessionSelect = { id: true, startsAt: true, source: true, title: true, buyUrl: true, withdrawnAt: true } as const;

function equalTimes(a: readonly number[], b: readonly number[]) {
  const right = [...b].sort((x, y) => x - y);
  return a.length === b.length && [...a].sort((x, y) => x - y).every((x, i) => x === right[i]);
}

// Keep the editor's calendar and publication in lockstep. Do not guess which
// booking row should move if times, durations or target dates are ambiguous.
function moveSlot(calendar: Prisma.JsonObject, oldAt: Date, nextAt: Date | null, oldEnd: unknown, newEnd: unknown) {
  const dates = calendar.dates;
  if (!Array.isArray(dates) || dates.length > MAX_SESSIONS) throw new EventSessionChangeError("UNSUPPORTED");
  const source = getLocalDateKey(oldAt);
  const target = nextAt ? getLocalDateKey(nextAt) : null;
  let moved: Prisma.JsonObject | undefined;
  const days = new Map<string, Prisma.JsonObject & { slots: Prisma.JsonObject[] }>();
  let total = 0;
  for (const day of dates) {
    if (!day || typeof day !== "object" || Array.isArray(day) || typeof day.isoDate !== "string" ||
        days.has(day.isoDate) || !Array.isArray(day.slots)) throw new EventSessionChangeError("UNSUPPORTED");
    const slots: Prisma.JsonObject[] = [];
    for (const slot of day.slots) {
      if (!slot || typeof slot !== "object" || Array.isArray(slot) || ++total > MAX_SESSIONS)
        throw new EventSessionChangeError("UNSUPPORTED");
      if (day.isoDate === source && slot.startTime === formatHHMM(oldAt)) {
        if (moved || (slot.endTime && slot.endTime !== oldEnd)) throw new EventSessionChangeError("UNSUPPORTED");
        moved = slot;
      } else {
        if (nextAt && target === day.isoDate && slot.startTime === formatHHMM(nextAt))
          throw new EventSessionChangeError("INVALID_CHANGE");
        slots.push(slot);
      }
    }
    if (slots.length || day.isoDate === target) days.set(day.isoDate, { ...day, slots });
  }
  if (!moved) throw new EventSessionChangeError("UNSUPPORTED");
  if (target && nextAt) {
    const day = days.get(target) ?? { isoDate: target, slots: [] as Prisma.JsonObject[] };
    day.slots.push({ ...moved, startTime: formatHHMM(nextAt), ...(typeof newEnd === "string" ? { endTime: newEnd } : {}) });
    day.slots.sort((a, b) => String(a.startTime).localeCompare(String(b.startTime)));
    days.set(target, day);
  }
  return { ...calendar, dates: [...days.values()] };
}

function changeFixedSchedule(value: Prisma.JsonValue, oldAt: Date, nextAt: Date | null) {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      value.repeatEnabled || value.simpleBookingDate || value.allDay ||
      (value.timeSlots && (typeof value.timeSlots !== "object" || Array.isArray(value.timeSlots) ||
        !Array.isArray(value.timeSlots.dates))) ||
      value.participationMode === "simple-booking" ||
      !Array.isArray(value.scheduleItems) || value.scheduleItems.length > MAX_SESSIONS) {
    throw new EventSessionChangeError("UNSUPPORTED");
  }
  const items: (Prisma.JsonObject & { date: string; startTime: string })[] = [];
  const oldDate = getLocalDateKey(oldAt);
  const oldTime = formatHHMM(oldAt);
  let matches = 0;
  let originalEnd: unknown, replacementEnd: unknown;
  for (const item of value.scheduleItems) {
    if (!item || typeof item !== "object" || Array.isArray(item) ||
        item.allDay || item.recurringEnabled || item.dateEnd || typeof item.date !== "string" ||
        typeof item.startTime !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(item.startTime) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(item.date)) throw new EventSessionChangeError("UNSUPPORTED");
    if (item.date !== oldDate || item.startTime !== oldTime) {
      items.push({ ...item, date: item.date, startTime: item.startTime });
      continue;
    }
    matches++;
    originalEnd = item.endTime;
    if (nextAt) {
      if (item.buyUrl || item.buyUrlOverrides) {
        throw new EventSessionChangeError("UNSUPPORTED");
      }
      const date = getLocalDateKey(nextAt);
      let endTime = item.endTime;
      if (endTime) {
        if (typeof endTime !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(endTime)) {
          throw new EventSessionChangeError("UNSUPPORTED");
        }
        const duration = localWallClockToUtc(oldDate, endTime).getTime() - oldAt.getTime();
        const end = new Date(nextAt.getTime() + duration);
        if (duration <= 0 || getLocalDateKey(end) !== date) throw new EventSessionChangeError("UNSUPPORTED");
        endTime = formatHHMM(end);
      }
      replacementEnd = endTime;
      items.push({ ...item, date, startTime: formatHHMM(nextAt), ...(endTime ? { endTime } : {}) });
    }
  }
  if (matches !== 1 || !items.length) throw new EventSessionChangeError("UNSUPPORTED");
  const calendar = value.timeSlots;
  const updated = calendar && typeof calendar === "object" && !Array.isArray(calendar) &&
    Array.isArray(calendar.dates) && calendar.dates.length
    ? moveSlot(calendar, oldAt, nextAt, originalEnd, replacementEnd) : null;
  if (!updated && value.participationMode === "time-slots") throw new EventSessionChangeError("UNSUPPORTED");
  // The shared editor reads the draft first. Keep its slot IDs and unrelated CTA fields.
  const draft = value.ctaStepDraft;
  let draftPatch = {};
  if (updated && draft && typeof draft === "object" && !Array.isArray(draft) &&
      draft.requestMode === "CALENDAR") {
    if (draft.calendarMode !== "DATE_AND_TIME" || !Array.isArray(draft.calendarDays) ||
        draft.calendarDays.length > MAX_SESSIONS) throw new EventSessionChangeError("UNSUPPORTED");
    const dates = draft.calendarDays.map(day => {
      if (!day || typeof day !== "object" || Array.isArray(day)) throw new EventSessionChangeError("UNSUPPORTED");
      return { ...day, isoDate: day.date };
    });
    const moved = moveSlot({ dates }, oldAt, nextAt, originalEnd, replacementEnd);
    const calendarDays = moved.dates.map(({ isoDate, ...day }) => ({
      ...day, id: day.id ?? isoDate, date: isoDate, capacity: day.capacity ?? null,
    }));
    draftPatch = { ctaStepDraft: { ...draft, calendarDays } };
  }
  // Mirror the editor's legacy projection from the first remaining row.
  return { ...value, ...draftPatch, ...(updated ? { timeSlots: updated } : {}), scheduleItems: items, dates: expandScheduleItemDates(items),
    startTime: items[0].startTime, endTime: items[0].endTime ?? null };
}

/**
 * Internal transaction boundary for one explicit organizer action.
 * Never call external services, indexers or notification transports in it.
 * The route adapter is responsible for normal post-commit projections and
 * cache invalidation. Do not retry a serialization failure with a new key.
 */
export async function executeEventSessionChange(
  db: PrismaClient,
  input: EventSessionChangeCommand,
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
      select: { updatedAt: true, scheduleJson: true, status: true, scheduleMode: true, bookingMode: true },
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
    if (input.action.kind === "TRANSFER" && activity.bookingMode !== "USE_PUBLICATION_SLOTS")
      throw new EventSessionChangeError("UNSUPPORTED");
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

    // New organizers must not withdraw a session that still has active
    // reservations owned by another tenant. No historical booking is moved
    // and no details about the other tenant's customers are returned.
    const historicalBooking = await tx.bookingRequest.findFirst({
      where: {
        activityId: input.activityId, publicationType: "EVENT", businessId: { not: input.businessId },
        status: { in: ["NEW", "CONFIRMED"] },
        OR: [
          { selectedSessionId: original.id },
          { selectedSessionId: null, requestedDate: new Date(getLocalDateKey(original.startsAt)),
            OR: [{ requestedTime: formatHHMM(original.startsAt) }, { requestedTime: null }] },
          { selectedSessionId: null, requestedDate: null },
        ],
      },
      select: { id: true },
    });
    if (historicalBooking) throw new EventSessionChangeError("UNSUPPORTED");

    if (nextAt && original.buyUrl) throw new EventSessionChangeError("UNSUPPORTED");
    const scheduleJson = changeFixedSchedule(activity.scheduleJson, original.startsAt, nextAt);
    // The complete bounded set is already locked through Activity. Use the
    // same active/future rule as syncActivityNextOccurrenceAt in this write.
    let nextOccurrenceAt = nextAt;
    for (const row of before) {
      if (row.id !== original.id && !row.withdrawnAt && row.startsAt >= now &&
          (!nextOccurrenceAt || row.startsAt < nextOccurrenceAt)) nextOccurrenceAt = row.startsAt;
    }
    if (!nextOccurrenceAt) throw new EventSessionChangeError("UNSUPPORTED");
    const quota = await captureEventBookingQuotaState(tx, input.activityId);
    // Preserve the exact old row even on the current legacy canonical writer.
    // The existing writer treats an already withdrawn missing row as history.
    const withdrawn = await tx.activitySession.updateMany({
      where: { id: original.id, activityId: input.activityId, source: null, withdrawnAt: null },
      data: { withdrawnAt: now },
    });
    if (withdrawn.count !== 1) throw new EventSessionChangeError("STALE");

    await tx.activity.update({ where: { id: input.activityId }, data: { scheduleJson, nextOccurrenceAt } });
    await replaceActivitySessionsFromScheduleJson({ prisma: tx, activityId: input.activityId, scheduleJson });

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
    const activeById = new Map(afterActive.map(row => [row.id, row]));
    const replacement = nextAt ? afterActive.find(row => row.startsAt.getTime() === nextAt.getTime()) : null;
    if ((nextAt && (!replacement || before.some(row => row.id === replacement.id))) ||
        afterActive.length !== unaffected.length + (nextAt ? 1 : 0) ||
        unaffected.some(row => {
          const current = activeById.get(row.id);
          return !current || current.title !== row.title || current.buyUrl !== row.buyUrl ||
            current.startsAt.getTime() !== row.startsAt.getTime();
        })) {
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
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }).catch((error: unknown) => {
    // A competing edit can invalidate the snapshot at SELECT FOR UPDATE.
    // Prisma wraps the raw SQL serialization failure differently from writes.
    if (error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === "P2034" || (error.code === "P2010" && error.meta?.code === "40001"))) {
      throw new EventSessionChangeError("STALE");
    }
    throw error;
  });
}
