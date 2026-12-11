export type PublicationBookingCounts = { requests:number; confirmed:number; completed:number };
export function emptyPublicationBookingCounts(): PublicationBookingCounts {
  return {requests:0,confirmed:0,completed:0};
}
