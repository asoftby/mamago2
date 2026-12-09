"use client";

import dynamic from "next/dynamic";
import { useCallback, useState } from "react";
import type { PlanBookingOccurrence } from "@/lib/event/planBookingOccurrence";
import type { EventCardCta } from "@/lib/event/eventCardCta";
import { addLinkedEventToPlan } from "@/lib/my-plan/addLinkedEventToPlan";

// The booking form and its data load only after a tap, never with the list.
const EventCardBookingLauncher = dynamic(
  () => import("./EventCardBookingLauncher").then((m) => m.EventCardBookingLauncher),
  { ssr: false },
);

const BUTTON_CLASS =
  "mt-2.5 inline-flex h-9 items-center justify-center rounded-full bg-primary px-4 text-[13px] font-semibold " +
  "text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-none " +
  "focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2";

export function EventCardCtaButton({ eventId, eventTitle, cta, planItemId, planOccurrence, onBooked }: {
  eventId: string;
  eventTitle: string;
  cta: EventCardCta;
  planItemId?: string;
  planOccurrence?: PlanBookingOccurrence;
  /** Called after our own booking form sent a request (e.g. to refresh «Мой план»). */
  onBooked?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  if (cta.kind === "link") {
    return (
      <a href={cta.url} target="_blank" rel="noopener noreferrer" className={BUTTON_CLASS}
        aria-label={`${cta.label}: ${eventTitle}`}
        onClick={() => {
          if (cta.planDate) addLinkedEventToPlan({ activityId: eventId, dateISO: cta.planDate, label: cta.label, title: eventTitle });
        }}>
        {cta.label}
      </a>
    );
  }
  return (
    <>
      <button type="button" className={BUTTON_CLASS} aria-haspopup="dialog" onClick={() => setOpen(true)}
        aria-label={`${cta.label}: ${eventTitle}`}>
        {cta.label}
      </button>
      {open ? <EventCardBookingLauncher eventId={eventId} planItemId={planItemId} planOccurrence={planOccurrence} onClose={close} onBooked={onBooked} /> : null}
    </>
  );
}
