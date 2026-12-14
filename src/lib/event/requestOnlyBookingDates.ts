import { addDaysLocal } from "@/lib/date/localDateKey";

/**
 * Request-type event bookings (BookingMode.REQUEST_ONLY: «Оставить заявку»,
 * internal «Предварительная запись», legacy requests) always carry a date.
 *
 * - An event with upcoming sessions: the parent picks one of them.
 * - An event without sessions whose schedule is open-ended (ALWAYS, ON_DEMAND,
 *   or RECURRING without materialised sessions): the parent picks a day within
 *   the next REQUEST_ONLY_DATE_HORIZON_DAYS days.
 * - Anything else (all sessions in the past): no booking.
 *
 * Shared by the event page (which dates to offer) and the booking service
 * (which dates to accept), so both always agree.
 */
export const REQUEST_ONLY_DATE_HORIZON_DAYS = 30;

const OPEN_ENDED_SCHEDULES = new Set(["ALWAYS", "ON_DEMAND", "RECURRING"]);

export function requestOnlyAllowsFreeDate(scheduleMode: string | null | undefined, upcomingSessionCount: number): boolean {
  return upcomingSessionCount === 0 && OPEN_ENDED_SCHEDULES.has(scheduleMode ?? "");
}

/** Day keys a parent may pick when the event has no sessions: today … today + horizon − 1. */
export function requestOnlyFreeDateKeys(todayKey: string): string[] {
  return Array.from({ length: REQUEST_ONLY_DATE_HORIZON_DAYS }, (_, i) => addDaysLocal(todayKey, i));
}

export function isRequestOnlyFreeDateAllowed(dateKey: string, todayKey: string): boolean {
  return dateKey >= todayKey && dateKey <= addDaysLocal(todayKey, REQUEST_ONLY_DATE_HORIZON_DAYS - 1);
}
