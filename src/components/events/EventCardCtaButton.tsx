"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useState } from "react";
import type { HomePlanAttribution } from "@/features/save/planAttribution";
import type { PlanBookingOccurrence } from "@/lib/event/planBookingOccurrence";
import { buildEventCardExternalCtaEvent, type EventCardCta } from "@/lib/event/eventCardCta";
import { trackExternalParticipationClick } from "@/features/my-plan/lib/externalParticipationClient";
import { addLinkedEventToPlan } from "@/lib/my-plan/addLinkedEventToPlan";
import { postProductTelemetryEvent } from "@/lib/analytics/client";

// The booking form and its data load only after a tap, never with the list.
const EventCardBookingLauncher = dynamic(
  () => import("./EventCardBookingLauncher").then((m) => m.EventCardBookingLauncher),
  { ssr: false },
);

const BASE_CLASS =
  "inline-flex items-center justify-center rounded-full px-4 text-[13px] font-semibold " +
  "transition-colors focus-visible:outline-none " +
  "focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2";
const BUTTON_CLASS = {
  // Under the text (e.g. «Мой план»).
  inline: `${BASE_CLASS} mt-2.5 h-9 bg-primary text-primary-foreground hover:bg-primary-hover`,
  // Compact action beside a status in the plan.
  plan: `${BASE_CLASS} h-10 shrink-0 whitespace-nowrap bg-primary text-primary-foreground hover:bg-primary-hover`,
  // In a listing row on phones, under the price.
  row: `${BASE_CLASS} h-9 whitespace-nowrap bg-[#FFE8DC] text-[14px] text-[#A84A22] hover:bg-[#FBDCCB]`,
  // On the poster: full width on phones (same 12px inset as the heart); white glass keeps the label legible on saturated artwork.
  cover: `${BASE_CLASS} pointer-events-auto h-9 w-full lg:w-auto border border-white/70 bg-white/90 text-neutral-900 shadow-[0_2px_12px_rgba(0,0,0,0.16)] ` +
    "backdrop-blur-xl backdrop-saturate-150 hover:bg-white",
} as const;

export function EventCardCtaButton({ eventId, eventTitle, cta, citySlug, planAttribution, planItemId, planOccurrence, onBooked, externalConfirmed = false, variant = "inline" }: {
  eventId: string;
  eventTitle: string;
  cta: EventCardCta;
  citySlug?: string;
  planAttribution?: HomePlanAttribution;
  planItemId?: string;
  planOccurrence?: PlanBookingOccurrence;
  /** Called after our own booking form sent a request (e.g. to refresh «Мой план»). */
  onBooked?: () => void;
  externalConfirmed?: boolean;
  /** "cover": overlaid on the card cover (full width on phones, bottom-right on desktop); "row": listing row on phones; "inline": under the text. */
  variant?: "inline" | "cover" | "plan" | "row";
}) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  if (cta.kind === "page") {
    return (
      <Link href={cta.url} prefetch={false} className={BUTTON_CLASS[variant]} aria-label={`${cta.label}: ${eventTitle}`}>
        {cta.label}
      </Link>
    );
  }
  if (cta.kind === "link") {
    const label = externalConfirmed ? (cta.label === "Купить билет" ? "Купить ещё" : "Записаться ещё") : cta.label;
    return (
      <a href={cta.url} target="_blank" rel="noopener noreferrer" className={BUTTON_CLASS[variant]}
        aria-label={`${label}: ${eventTitle}`}
        onClick={() => {
          // Cover links bypass the detail page's CTA handler. Count the explicit
          // click once, without blocking navigation or claiming a transaction.
          if (variant === "cover" || variant === "row") {
            void postProductTelemetryEvent(buildEventCardExternalCtaEvent({ eventId, citySlug, cta }));
          }
          if (planItemId && planOccurrence) trackExternalParticipationClick({ planItemId, activityId: eventId, date: planOccurrence.date, startsAt: planOccurrence.startsAt });
          else if (cta.planDate) addLinkedEventToPlan({ activityId: eventId, dateISO: cta.planDate, label: cta.label, title: eventTitle, planAttribution });
        }}>
        {label}
      </a>
    );
  }
  return (
    <>
      <button type="button" className={BUTTON_CLASS[variant]} aria-haspopup="dialog" onClick={() => setOpen(true)}
        aria-label={`${cta.label}: ${eventTitle}`}>
        {cta.label}
      </button>
      {open ? <EventCardBookingLauncher eventId={eventId} planItemId={planItemId} planOccurrence={planOccurrence} onClose={close} onBooked={onBooked} /> : null}
    </>
  );
}
