"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { nextPartyPreviewBatch, PARTY_PREVIEW_INTERVAL_MS, type PartyAvailability } from "@/lib/birthday/partyAvailability";

export type OfferAvailability = PartyAvailability;
export type AvailabilitySlot = { date: string; timeFrom: string; timeTo: string; childrenCount: number };

/** Visible cards only. One paced request at a time; successful and unknown results are deduplicated per selected slot. */
export function useOfferAvailability(
  offerIds: string[], slot: AvailabilitySlot | null, gridRef: RefObject<HTMLDivElement | null>,
): Record<string, OfferAvailability> {
  const slotKey = slot ? new URLSearchParams({
    date: slot.date, timeFrom: slot.timeFrom, timeTo: slot.timeTo,
    childrenCount: String(slot.childrenCount), adultsCount: "0",
  }).toString() : null;
  const idsKey = offerIds.join(",");
  const cache = useRef<{ slot: string; completed: Map<string, OfferAvailability> } | null>(null);
  const lastStartedAt = useRef(0);
  const [results, setResults] = useState<{ slot: string; values: Record<string, OfferAvailability> } | null>(null);

  useEffect(() => {
    const grid = gridRef.current;
    if (!slotKey || !idsKey || !grid) return;
    let current = cache.current;
    if (!current || current.slot !== slotKey) {
      current = { slot: slotKey, completed: new Map() };
      cache.current = current;
    }
    const completed = current.completed;
    const controller = new AbortController();
    const visible = new Set<string>();
    const allowed = new Set(idsKey.split(","));
    let timer: ReturnType<typeof setTimeout> | undefined;
    let running = false;

    const schedule = () => {
      if (controller.signal.aborted || running || timer !== undefined ||
        nextPartyPreviewBatch(visible, completed).length === 0) return;
      timer = setTimeout(() => {
        timer = undefined;
        void flush();
      }, Math.max(0, PARTY_PREVIEW_INTERVAL_MS - (Date.now() - lastStartedAt.current)));
    };
    const flush = async () => {
      const batch = nextPartyPreviewBatch(visible, completed);
      if (!batch.length || controller.signal.aborted) return;
      running = true;
      lastStartedAt.current = Date.now();
      const params = new URLSearchParams(slotKey);
      for (const id of batch) params.append("offerIds", id);
      try {
        const response = await fetch(`/api/public/party-availability?${params}`, { signal: controller.signal });
        const body = response.ok ? await response.json() as { availabilityByOffer?: Record<string, OfferAvailability> } : null;
        if (controller.signal.aborted) return;
        for (const id of batch) {
          const value = body?.availabilityByOffer?.[id];
          completed.set(id, value === "AVAILABLE" || value === "UNAVAILABLE" ? value : "UNKNOWN");
        }
      } catch {
        if (controller.signal.aborted) return;
        for (const id of batch) completed.set(id, "UNKNOWN");
      } finally {
        running = false;
        if (!controller.signal.aborted) {
          setResults({ slot: slotKey, values: Object.fromEntries(completed) });
          schedule();
        }
      }
    };

    let observer: IntersectionObserver | undefined;
    if (typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(entries => {
        for (const entry of entries) {
          const id = (entry.target as HTMLElement).dataset.partyOfferId;
          if (!id || !allowed.has(id)) continue;
          if (entry.isIntersecting) visible.add(id);
          else visible.delete(id);
        }
        schedule();
      }, { rootMargin: "160px" });
      grid.querySelectorAll("[data-party-offer-id]").forEach(card => observer!.observe(card));
    } else {
      // Legacy browsers can preview a single bounded page, not the whole catalog.
      for (const id of nextPartyPreviewBatch(allowed, completed)) visible.add(id);
      schedule();
    }

    return () => {
      controller.abort();
      observer?.disconnect();
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [gridRef, idsKey, slotKey]);

  return results && results.slot === slotKey ? results.values : {};
}
