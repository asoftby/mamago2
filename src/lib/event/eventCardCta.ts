import { decorateStoredTicketLink } from "@/lib/abws/saleframeUrl";
import { getLocalDateKey } from "@/lib/date/localDateKey";
import { getEventBookingSchedule } from "@/lib/event/eventBookingSchedule";

const BOOKING: EventCardCta = { kind: "booking", label: "Записаться" };

/**
 * Action shown at the bottom of an event card in lists (decision 2026-12-08).
 *
 * - "booking": our own booking form («Записаться»). The card loads the form
 *   only on tap from /api/public/events/[id]/booking, so lists stay light.
 * - "link": an outside page — a ticket shop («Купить билет») or the
 *   organiser's registration page («Записаться»).
 * - null: no button (walk-in, info only, phone pre-registration). The card
 *   still shows the price or «Бесплатно» under the title.
 *
 * Computed on the server from columns the listing query already loads; the
 * card receives only this small object.
 */
export type EventCardCta =
  | { kind: "booking"; label: "Записаться" }
  | {
      kind: "link";
      label: "Купить билет" | "Записаться";
      url: string;
      /**
       * Nearest upcoming day (YYYY-MM-DD, Minsk). When set, a tap on the link
       * also puts the event in the parent's plan on that day — we cannot know
       * whether they bought a ticket outside, but the plan keeps a reminder.
       */
      planDate?: string;
    };

export type EventCardCtaSource = {
  bookingEnabled?: boolean | null;
  bookingMode?: string | null;
  businessId?: string | null;
  scheduleJson?: unknown;
};

function scheduleString(scheduleJson: unknown, key: string): string | null {
  if (!scheduleJson || typeof scheduleJson !== "object" || Array.isArray(scheduleJson)) return null;
  const value = (scheduleJson as Record<string, unknown>)[key];
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function httpUrl(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? value : null;
  } catch {
    return null;
  }
}

/**
 * Mirrors the server's booking-form rules (resolveSimpleBooking) closely enough
 * that the card never offers «Записаться» for a form that cannot open: slot
 * modes need at least one configured slot from today on.
 */
export function resolveEventCardCta(source: EventCardCtaSource, now: Date = new Date()): EventCardCta | null {
  const mode = scheduleString(source.scheduleJson, "participationMode");
  if (mode === "external-link") {
    const ticket = httpUrl(scheduleString(source.scheduleJson, "ticketLink"));
    return ticket ? { kind: "link", label: "Купить билет", url: decorateStoredTicketLink(ticket) } : null;
  }
  const prebookMethod = mode === "prebook" ? scheduleString(source.scheduleJson, "prebookMethod") : null;
  if (prebookMethod === "link") {
    const url = httpUrl(scheduleString(source.scheduleJson, "prebookUrl"));
    return url ? { kind: "link", label: "Записаться", url } : null;
  }
  if (!source.bookingEnabled || !source.businessId) return null;
  if (source.bookingMode === "REQUEST_ONLY" &&
    (mode === "request" || mode === "simple-booking" || mode == null || prebookMethod === "internal")) {
    return BOOKING;
  }
  const configured = getEventBookingSchedule(source.scheduleJson, source.bookingMode);
  const legacyScheduled = (mode == null || mode === "walk-in") && configured.size > 0;
  if (mode !== "time-slots" && mode !== "simple-booking" && !legacyScheduled) return null;
  if (source.bookingMode !== "USE_PUBLICATION_DATES" && source.bookingMode !== "USE_PUBLICATION_SLOTS") return null;
  const today = getLocalDateKey(now);
  const wantsTime = source.bookingMode === "USE_PUBLICATION_SLOTS";
  for (const slot of configured.values()) {
    if (slot.date >= today && slot.capacity !== 0 && Boolean(slot.startTime) === wantsTime) return BOOKING;
  }
  return null;
}

/** Adds the plan day to an outside link, from the event's next occurrence (if it is still ahead). */
export function withEventCardPlanDate(
  cta: EventCardCta | null,
  nextAt: Date | null | undefined,
  now: Date = new Date(),
): EventCardCta | null {
  if (!cta || cta.kind !== "link" || !nextAt || nextAt.getTime() < now.getTime()) return cta;
  return { ...cta, planDate: getLocalDateKey(nextAt) };
}

/** Caption after an outside link put the event in the plan (decision 2026-12-08). */
export function linkedEventPlanCaption(label: string): string {
  return label === "Записаться"
    ? "Мы не знаем, записались ли вы, но добавили событие в План, чтобы не забыть"
    : "Мы не знаем, купили ли вы билет, но добавили событие в План, чтобы не забыть";
}
