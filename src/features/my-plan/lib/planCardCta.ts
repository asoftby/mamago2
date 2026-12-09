import type { EventCardCta } from "@/lib/event/eventCardCta";

const ACTIVE_BOOKING = new Set(["NEW", "CONFIRMED", "COMPLETED"]);

/**
 * «Записаться» / «Купить билет» on a plan card (decision 2026-12-08): shown for
 * an event that needs registration while the family has no active booking on
 * this plan item, the event is still on sale, and the day has not passed.
 */
export function planCardCta(input: {
  cta?: EventCardCta | null;
  bookingStatus?: string | null;
  unavailable: boolean;
  itemStatus?: string | null;
  date: string;
  todayKey: string;
}): EventCardCta | null {
  if (!input.cta || input.unavailable || input.itemStatus === "CANCELLED") return null;
  if (input.bookingStatus && ACTIVE_BOOKING.has(input.bookingStatus)) return null;
  if (input.date < input.todayKey) return null;
  return input.cta;
}
