import type { Prisma } from "@prisma/client";
import { localWallClockToUtc } from "@/lib/date/localDateKey";
import { extractScheduleOccurrences } from "@/lib/event/materializeScheduleSessions";

export const FOREIGN_SESSION_BOOKINGS = "FOREIGN_SESSION_BOOKINGS";
export const FOREIGN_SESSION_BOOKINGS_MESSAGE =
  "Нельзя отменить или перенести сеанс, пока по нему есть активные заявки прежнего бизнеса.";

export class ForeignSessionBookingsError extends Error {
  readonly code = FOREIGN_SESSION_BOOKINGS;
  constructor() {
    super(FOREIGN_SESSION_BOOKINGS_MESSAGE);
    this.name = "ForeignSessionBookingsError";
  }
}

const ACTIVE_BOOKING_STATUSES = ["NEW", "CONFIRMED"] as const;

export function withdrawnSessionIdsForSchedule(
  sessions: { id: string; startsAt: Date; withdrawnAt: Date | null }[],
  scheduleJson: unknown,
): string[] {
  const desired = new Set(
    extractScheduleOccurrences(scheduleJson).map((occurrence) =>
      localWallClockToUtc(occurrence.date, occurrence.startTime).getTime(),
    ),
  );
  return sessions
    .filter((session) => !session.withdrawnAt && !desired.has(session.startsAt.getTime()))
    .map((session) => session.id);
}

export async function hasForeignActiveSessionBookings(
  db: Pick<Prisma.TransactionClient, "bookingRequest">,
  input: {
    activityId: string;
    sessionIds: string[];
    currentBusinessId: string | null;
  },
): Promise<boolean> {
  if (input.sessionIds.length === 0) return false;
  const row = await db.bookingRequest.findFirst({
    where: {
      activityId: input.activityId,
      selectedSessionId: { in: input.sessionIds },
      publicationType: "EVENT",
      kind: "STANDARD",
      status: { in: [...ACTIVE_BOOKING_STATUSES] },
      ...(input.currentBusinessId ? { businessId: { not: input.currentBusinessId } } : {}),
    },
    select: { id: true },
  });
  return Boolean(row);
}

export async function assertNoForeignActiveSessionBookings(
  db: Pick<Prisma.TransactionClient, "bookingRequest" | "activitySession">,
  input: {
    activityId: string;
    sessionIds: string[];
    currentBusinessId: string | null;
  },
): Promise<void> {
  if (await hasForeignActiveSessionBookings(db, input)) {
    throw new ForeignSessionBookingsError();
  }
}
