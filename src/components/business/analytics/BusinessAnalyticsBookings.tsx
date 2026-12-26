import type { PublicationBookingCounts } from "@/lib/business/publicationBookingCounts";

export function BusinessAnalyticsBookings({ bookings }: { bookings: PublicationBookingCounts }) {
  if (!bookings.requests) return null;
  return <section className="space-y-1 border-b border-[#EFE9DF] pb-4">
    <h3 className="text-[16px] font-semibold text-[#141210]">Заявки через mamaGo: {bookings.requests.toLocaleString("ru-RU")}</h3>
    <p className="text-[14px] text-[#6F675F]">Подтверждено или завершено: {bookings.confirmed.toLocaleString("ru-RU")} · завершено: {bookings.completed.toLocaleString("ru-RU")}</p>
    <p className="text-[12px] text-[#8a8179]">Без ручных записей и внешних покупок.</p>
  </section>;
}
