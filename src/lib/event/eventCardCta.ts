import { decorateStoredTicketLink } from "@/lib/abws/saleframeUrl";
import { getLocalDateKey, localWallClockToUtc } from "@/lib/date/localDateKey";
import { getEventBookingSchedule } from "@/lib/event/eventBookingSchedule";
import type { TrackUserEventInput } from "@/lib/analytics/types";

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
  /** Занятия и праздники: страница предложения, сразу с окном записи или заказа. */
  | { kind: "page"; label: "Записаться" | "Заказать"; url: string }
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

/** First-party intent from a card cover; never a purchase or created booking. */
export function buildEventCardExternalCtaEvent(input: {
  eventId: string;
  citySlug?: string;
  cta: Extract<EventCardCta, { kind: "link" }>;
}): TrackUserEventInput {
  return {
    eventType: "CTA_CLICK",
    entityType: "EVENT",
    entityId: input.eventId,
    vertical: "CITY",
    ...(input.citySlug ? { citySlug: input.citySlug } : {}),
    meta: {
      source: "listing",
      targetAction: input.cta.label === "Купить билет" ? "buy" : "book",
      ctaSurface: "event_card_cover",
      external: true,
    },
  };
}

export type EventCardCtaSource = {
  bookingEnabled?: boolean | null;
  bookingMode?: string | null;
  businessId?: string | null;
  scheduleJson?: unknown;
  /** Server-verified future session or eligible open-ended request date. */
  hasBookableSlot?: boolean;
  /** When a card recommends a particular occurrence, another date or slot cannot qualify it. */
  occurrenceAt?: Date;
  /** Sessions with their own ticket links, when the query loaded them. */
  sessions?: ReadonlyArray<{ startsAt: Date; buyUrl?: string | null; isSaleOpen?: boolean | null; withdrawnAt?: Date | null }>;
};

/** Ticket link of the nearest upcoming session still on sale (or of the recommended occurrence). */
function sessionTicketLink(source: EventCardCtaSource, now: Date): string | null {
  const open = (source.sessions ?? [])
    .filter(s => !s.withdrawnAt && s.isSaleOpen !== false && s.startsAt.getTime() >= now.getTime())
    .filter(s => !source.occurrenceAt || s.startsAt.getTime() === source.occurrenceAt.getTime())
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  for (const session of open) {
    const url = httpUrl(session.buyUrl?.trim() || null);
    if (url) return url;
  }
  return null;
}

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

/** Exact configured slot minutes in the publication time zone. The server
 * verifies these against live ActivitySession rows, not ranking projections. */
export function getConfiguredFutureSlotStarts(source: EventCardCtaSource, now: Date): Date[] {
  if (!source.bookingEnabled || !source.businessId || source.bookingMode !== "USE_PUBLICATION_SLOTS") return [];
  const today = getLocalDateKey(now);
  return [...getEventBookingSchedule(source.scheduleJson, source.bookingMode).values()]
    .filter(slot => slot.startTime && slot.capacity !== 0 && slot.date >= today)
    .map(slot => localWallClockToUtc(slot.date, slot.startTime))
    .filter(start => start.getTime() + 60_000 > now.getTime())
    .filter(start => !source.occurrenceAt || Math.floor(start.getTime() / 60_000) === Math.floor(source.occurrenceAt.getTime() / 60_000));
}

/**
 * Mirrors the server's booking-form rules (resolveSimpleBooking) closely enough
 * that the card never offers «Записаться» for a form that cannot open: slot
 * modes need at least one configured slot from today on.
 */
export function resolveEventCardCta(source: EventCardCtaSource, now: Date = new Date()): EventCardCta | null {
  const mode = scheduleString(source.scheduleJson, "participationMode");
  if (mode === "external-link") {
    const ticket = sessionTicketLink(source, now) ?? httpUrl(scheduleString(source.scheduleJson, "ticketLink"));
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
    return source.hasBookableSlot ? BOOKING : null;
  }
  const configured = getEventBookingSchedule(source.scheduleJson, source.bookingMode);
  const legacyScheduled = (mode == null || mode === "walk-in") && configured.size > 0;
  if (mode !== "time-slots" && mode !== "simple-booking" && !legacyScheduled) return null;
  if (source.bookingMode !== "USE_PUBLICATION_DATES" && source.bookingMode !== "USE_PUBLICATION_SLOTS") return null;
  const today = getLocalDateKey(now);
  if (source.bookingMode === "USE_PUBLICATION_SLOTS") {
    return source.hasBookableSlot && getConfiguredFutureSlotStarts(source, now).length > 0 ? BOOKING : null;
  }
  const selectedDate = source.occurrenceAt && getLocalDateKey(source.occurrenceAt);
  for (const slot of configured.values()) {
    if (selectedDate && slot.date !== selectedDate) continue;
    if (slot.date >= today && slot.capacity !== 0 && !slot.startTime) return BOOKING;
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
    ? "После записи отметьте это в «Моём плане»."
    : "После покупки отметьте билеты в «Моём плане».";
}
