import { randomUUID } from "node:crypto";
import { BookingMode, BookingStatus } from "@prisma/client";
import prisma from "@/lib/prisma";
import { checkRateLimit } from "@/lib/security/rateLimit";
import { logAdminAudit } from "@/server/services/adminAuditLog.service";
import { parseStoredChildren, formatChildLabel } from "@/lib/booking/bookingParticipants";
import { getEventSeatPolicy } from "@/lib/booking/eventSeatPolicy";
import { eventBookingSlotKey, getEventBookingSchedule } from "@/lib/event/eventBookingSchedule";
import { addDaysLocal, getLocalDateKey, localWallClockToUtc } from "@/lib/date/localDateKey";
import { eventRosterWhere, canShowEventRosterNames } from "@/lib/business/eventRosterScope";
import { formatHHMM } from "@/lib/formatters/date";

export const EVENT_ROSTER_PAGE_SIZE = 100;
const SESSION_FIELDS = { id: true, startsAt: true, title: true } as const;

/** Участники одного сеанса. null — событие не принадлежит бизнесу или сеанс не найден. */
export async function getEventRoster({ businessId, userId, userRole, activityId, sessionId, date, page }: {
  businessId: string; userId: string; userRole: Parameters<typeof logAdminAudit>[0]["actorRole"]; activityId: string;
  sessionId?: string; date?: string; page: number;
}) {
  // Tenant scope is mandatory. Do not load attendees before ownership is checked.
  const activity = await prisma.activity.findFirst({
    where: { id: activityId, businessId, type: "EVENT" },
    select: { id: true, updatedAt: true, scheduleMode: true, bookingCapacityPerSlot: true, scheduleJson: true, bookingMode: true },
  });
  if (!activity) return null;

  const now = new Date();
  // Explicitly requested past/far-future sessions must remain reachable even
  // when an event has more than 150 occurrences.
  const [sessions, withdrawn] = await Promise.all([
    prisma.activitySession.findMany({
      where: { activityId, withdrawnAt: null }, select: SESSION_FIELDS, orderBy: { startsAt: "asc" }, take: 150,
    }),
    // Заявки на снятых сеансах остаются на прежнее время, их нельзя потерять.
    prisma.bookingRequest.findMany({
      where: {
        businessId, activityId, publicationType: "EVENT", kind: "STANDARD",
        status: { in: ["NEW", "CONFIRMED"] },
        session: { activityId, withdrawnAt: { not: null } },
      },
      select: { id: true, requestNumber: true, session: { select: { startsAt: true } } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: EVENT_ROSTER_PAGE_SIZE,
    }),
  ]);
  const listed = sessionId
    ? sessions.find((s) => s.id === sessionId)
    : date ? sessions.find((s) => getLocalDateKey(s.startsAt) === date) : undefined;
  // Never silently show another day if a date/deep link cannot be resolved.
  const requested = !listed && (sessionId || date)
    ? await prisma.activitySession.findFirst({
        where: {
          activityId, withdrawnAt: null,
          ...(sessionId ? { id: sessionId } : {
            startsAt: { gte: localWallClockToUtc(date!, "00:00"), lt: localWallClockToUtc(addDaysLocal(date!, 1), "00:00") },
          }),
        },
        select: SESSION_FIELDS,
        orderBy: { startsAt: "asc" },
      })
    : null;
  if ((sessionId || date) && !listed && !requested) return null;
  if (requested) sessions.push(requested);
  sessions.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const selected = listed ?? requested ?? sessions.find((s) => s.startsAt >= now) ?? sessions[sessions.length - 1];

  const base = {
    sessions: sessions.map((s) => ({ id: s.id, title: s.title, startsAt: s.startsAt.toISOString() })),
    withdrawn: withdrawn.map((w) => ({ id: w.id, number: w.requestNumber, startsAt: w.session?.startsAt.toISOString() ?? null })),
  };
  if (!selected) return { ...base, session: null };

  const editable = selected.startsAt > now && ["MULTI_DATE", "ONE_TIME"].includes(activity.scheduleMode ?? "");
  const canCancel = editable && Boolean(await prisma.activitySession.findFirst({
    where: { activityId, id: { not: selected.id }, withdrawnAt: null, startsAt: { gt: now } },
    select: { id: true },
  }));
  const canTransfer = editable && activity.bookingMode === BookingMode.USE_PUBLICATION_SLOTS;
  const slotTime = formatHHMM(selected.startsAt);
  const where = eventRosterWhere({ businessId, activityId, sessionStartsAt: selected.startsAt, bookingMode: activity.bookingMode });
  // Counts use a full aggregate, never the paginated rows.
  const groups = await prisma.bookingRequest.groupBy({
    by: ["status"], where, _count: { _all: true }, _sum: { adultsCount: true, childrenCount: true },
  });
  const bookings = groups.reduce((sum, g) => sum + g._count._all, 0);
  const adults = groups.reduce((sum, g) => sum + (g._sum.adultsCount ?? 0), 0);
  const children = groups.reduce((sum, g) => sum + (g._sum.childrenCount ?? 0), 0);

  const policy = getEventSeatPolicy(activity.scheduleJson);
  const slot = getEventBookingSchedule(activity.scheduleJson, activity.bookingMode)
    .get(eventBookingSlotKey(getLocalDateKey(selected.startsAt), activity.bookingMode === BookingMode.USE_PUBLICATION_DATES ? "" : slotTime));
  // Максимум группы: отдельные лимиты, лимит только детей или взрослых, либо общий.
  const capacity = slot?.capacity ?? activity.bookingCapacityPerSlot ?? null;
  const limits = policy.mode === "SEPARATE"
    ? { adults: policy.adultsCapacity, children: policy.childrenCapacity, total: null }
    : {
        adults: policy.mode === "ADULTS" ? capacity : null,
        children: policy.mode === "CHILDREN" ? capacity : null,
        total: policy.mode === "ALL" ? capacity : null,
      };

  // Bulk names are disclosed only on the Minsk event day, for check-in, and
  // only after the rate limit + durable audit below. Pre-event counts remain.
  const showNames = canShowEventRosterNames({ now, sessionStartsAt: selected.startsAt });
  if (showNames) {
    const rate = await checkRateLimit("business_event_roster:" + businessId + ":" + userId, 40, 15 * 60 * 1000);
    if (!rate.allowed) return { limited: true as const };
    await logAdminAudit({
      actorId: userId, actorRole: userRole, action: "BUSINESS_EVENT_ATTENDEE_ROSTER_VIEWED",
      entityType: "ACTIVITY_SESSION", entityId: selected.id,
      metadata: { businessId, activityId, page },
    });
  }

  const rows = await prisma.bookingRequest.findMany({
    where,
    select: { id: true, customerName: true, status: true, source: true, adultsCount: true, childrenCount: true, participantChildren: true },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    skip: (page - 1) * EVENT_ROSTER_PAGE_SIZE,
    take: EVENT_ROSTER_PAGE_SIZE,
  });

  return {
    ...base,
    session: {
      id: selected.id,
      title: selected.title,
      startsAt: selected.startsAt.toISOString(),
      bookings, adults, children, limits,
      showNames,
      page,
      pages: Math.max(1, Math.ceil(bookings / EVENT_ROSTER_PAGE_SIZE)),
      rows: rows.map((row, index) => ({
        id: row.id,
        name: showNames ? (row.customerName?.trim() || "Контакт не указан") : `Запись ${(page - 1) * EVENT_ROSTER_PAGE_SIZE + index + 1}`,
        adults: row.adultsCount ?? 0,
        children: row.childrenCount ?? 0,
        childLabels: showNames ? parseStoredChildren(row.participantChildren).map(formatChildLabel) : [],
        manual: row.source === "MANUAL",
        waiting: row.status === BookingStatus.NEW,
      })),
      change: canTransfer || canCancel
        ? { canTransfer, canCancel, expected: activity.updatedAt.toISOString(), requestKey: randomUUID() } : null,
    },
  };
}

export type EventRoster = NonNullable<Awaited<ReturnType<typeof getEventRoster>>>;
