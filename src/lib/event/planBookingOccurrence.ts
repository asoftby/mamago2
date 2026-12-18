import type { EventBookingSlot } from "./eventPageTypes";
import { formatHHMM } from "@/lib/formatters/date";

export type PlanBookingOccurrence = { date: string; startsAt?: string | null };

/** A booking from the plan must not silently default to a different occurrence. */
export function restrictPlanBookingSlots(slots: EventBookingSlot[], occurrence?: PlanBookingOccurrence): EventBookingSlot[] {
  if (!occurrence) return slots;
  const time = occurrence.startsAt ? formatHHMM(occurrence.startsAt) : "";
  return slots.filter(slot => slot.isoDate === occurrence.date && (!time || !slot.startTime || slot.startTime === time));
}
