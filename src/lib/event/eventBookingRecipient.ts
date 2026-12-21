export function needsEventBookingRecipient(data: { participationMode: string; prebookMethod?: string | null }): boolean {
  return data.participationMode === "time-slots"
    || data.participationMode === "simple-booking"
    || data.participationMode === "request"
    || (data.participationMode === "prebook" && data.prebookMethod === "internal");
}

export type EventBookingRecipient = { name: string; active: boolean; inCurrentCabinet: boolean };
export type EventBookingRecipientState =
  | { status: "loading" | "error" }
  | { status: "ready"; recipient: EventBookingRecipient | null };
