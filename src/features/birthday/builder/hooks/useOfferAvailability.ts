"use client";

import { useEffect, useState } from "react";

export type OfferAvailability = "AVAILABLE" | "UNAVAILABLE" | "UNKNOWN";
export type AvailabilitySlot = { date: string; timeFrom: string; timeTo: string; childrenCount: number };

/**
 * Свободно ли в выбранный день и время — только для показанных карточек.
 * Та же предварительная проверка, что и в заявке; окончательно подтверждает бизнес.
 */
export function useOfferAvailability(offerIds: string[], slot: AvailabilitySlot | null): Record<string, OfferAvailability> {
  const slotKey = slot ? new URLSearchParams({
    date: slot.date, timeFrom: slot.timeFrom, timeTo: slot.timeTo,
    childrenCount: String(slot.childrenCount), adultsCount: "0",
  }).toString() : null;
  const idsKey = offerIds.join(",");
  const [results, setResults] = useState<Record<string, OfferAvailability>>({});

  useEffect(() => {
    if (!slotKey || !idsKey) return;
    const controller = new AbortController();
    for (const id of idsKey.split(",")) {
      const key = `${id}?${slotKey}`;
      void fetch(`/api/public/party-availability?offerId=${encodeURIComponent(id)}&${slotKey}`, { signal: controller.signal })
        .then((response) => (response.ok ? response.json() : null))
        .then((body: { availability?: OfferAvailability } | null) => {
          if (body?.availability) setResults((current) => ({ ...current, [key]: body.availability! }));
        })
        .catch(() => { /* Без ответа строка о времени просто не показывается. */ });
    }
    return () => controller.abort();
  }, [idsKey, slotKey]);

  return Object.fromEntries(offerIds.flatMap((id) => {
    const value = results[`${id}?${slotKey}`];
    return value ? [[id, value]] : [];
  }));
}
