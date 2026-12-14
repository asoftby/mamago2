import type { PublicationBookingCounts } from "@/lib/business/publicationBookingCounts";

export function BusinessAnalyticsBookings({ bookings }: { bookings: PublicationBookingCounts }) {
  if (!bookings.requests) return null;
  return <section className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4">
    <h3 className="font-semibold">Заявки и записи через mamaGo</h3>
    <div className="grid grid-cols-3 gap-3">
      {([["Получено",bookings.requests],["Подтверждено или завершено",bookings.confirmed],["Завершено",bookings.completed]] as const).map(([label,count])=><div key={label} className="min-w-0"><p className="text-xl font-semibold tabular-nums">{count.toLocaleString("ru-RU")}</p><p className="text-xs text-stone-500">{label}</p></div>)}
    </div>
    <p className="text-xs text-stone-500">Заявки, созданные клиентами в выбранный период, по текущим статусам. Ручные записи и внешние покупки не учитываются.</p>
  </section>;
}
