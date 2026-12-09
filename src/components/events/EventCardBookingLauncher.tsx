"use client";

import { useEffect, useRef, useState } from "react";
import { EventSimpleBookingModal } from "@/components/event-page/EventSimpleBookingModal";
import type { PlanBookingOccurrence } from "@/lib/event/planBookingOccurrence";
import type { EventSimpleBookingData } from "@/lib/event/eventPageTypes";
import { toast } from "@/lib/toast";

type CardBookingResponse = {
  booking: EventSimpleBookingData | null;
  title: string;
  imageUrl: string | null;
  venue: string | null;
  priceLabel: string | null;
  isAuthenticated: boolean;
};

/** Loads the booking form for one event card on tap and opens the shared modal. */
export function EventCardBookingLauncher({ eventId, planItemId, planOccurrence, onClose, onBooked }: {
  eventId: string;
  planItemId?: string;
  planOccurrence?: PlanBookingOccurrence;
  onClose: () => void;
  onBooked?: () => void;
}) {
  const [data, setData] = useState<CardBookingResponse | null>(null);
  const booked = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/public/events/${encodeURIComponent(eventId)}/booking`, {
      credentials: "include",
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) throw new Error("unavailable");
        const body = (await res.json()) as CardBookingResponse;
        if (!body.booking) {
          toast.error("Запись на это событие сейчас недоступна");
          onClose();
          return;
        }
        setData(body);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        void error;
        toast.error("Не получилось открыть запись. Попробуйте ещё раз");
        onClose();
      });
    return () => controller.abort();
  }, [eventId, onClose]);

  if (!data?.booking) return null;
  return (
    <EventSimpleBookingModal
      open
      onOpenChange={(next) => {
        if (next) return;
        onClose();
        if (booked.current) onBooked?.();
      }}
      eventTitle={data.title}
      priceLabel={data.priceLabel ?? undefined}
      eventImageUrl={data.imageUrl}
      eventVenue={data.venue}
      booking={data.booking}
      planItemId={planItemId}
      planOccurrence={planOccurrence}
      isAuthenticated={data.isAuthenticated}
      onBooked={() => { booked.current = true; }}
    />
  );
}
