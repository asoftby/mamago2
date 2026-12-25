import type { Prisma } from "@prisma/client";
import { getLocalDateKey, localWallClockToUtc } from "@/lib/date/localDateKey";
import { extractScheduleOccurrences } from "@/lib/event/materializeScheduleSessions";
import { formatHHMM } from "@/lib/formatters/date";

export const FOREIGN_SESSION_BOOKINGS_MESSAGE =
  "Нельзя отменить или перенести сеанс, пока по нему есть активные заявки прежнего организатора.";

export class ForeignSessionBookingsError extends Error {
  readonly code = "FOREIGN_SESSION_BOOKINGS";
  constructor() {
    super(FOREIGN_SESSION_BOOKINGS_MESSAGE);
    this.name = "ForeignSessionBookingsError";
  }
}

type SessionRef = { id: string; startsAt: Date };

export function withdrawnSessionsForSchedule<T extends SessionRef>(sessions: T[], scheduleJson: unknown): T[] {
  const desired = new Set(extractScheduleOccurrences(scheduleJson)
    .map(({ date, startTime }) => localWallClockToUtc(date, startTime).getTime()));
  return sessions.filter((session) => !desired.has(session.startsAt.getTime()));
}

/**
 * After reassignment the new organizer must not withdraw a session that still has
 * active requests of the previous one. Only a yes/no leaves this function: nothing
 * about the other business or its customers.
 */
export async function hasForeignActiveSessionBookings(
  db: Pick<Prisma.TransactionClient, "bookingRequest">,
  input: { activityId: string; sessions: SessionRef[]; currentBusinessId: string | null },
): Promise<boolean> {
  if (input.sessions.length === 0) return false;
  const row = await db.bookingRequest.findFirst({
    where: {
      activityId: input.activityId, publicationType: "EVENT",
      ...(input.currentBusinessId ? { businessId: { not: input.currentBusinessId } } : {}),
      status: { in: ["NEW", "CONFIRMED"] },
      OR: [
        { selectedSessionId: { in: input.sessions.map((session) => session.id) } },
        ...input.sessions.map((session) => ({
          selectedSessionId: null, requestedDate: new Date(getLocalDateKey(session.startsAt)),
          OR: [{ requestedTime: formatHHMM(session.startsAt) }, { requestedTime: null }],
        })),
        { selectedSessionId: null, requestedDate: null },
      ],
    },
    select: { id: true },
  });
  return row !== null;
}
