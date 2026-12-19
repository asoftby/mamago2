import type { EventBookingRecipientState } from "@/lib/event/eventBookingRecipient";

export function EventBookingRecipientNotice({ state }: { state: EventBookingRecipientState }) {
  if (state.status !== "ready") {
    return <p role="status" className="text-sm text-muted-foreground">{
      state.status === "loading" ? "Проверяем получателя записей…" : "Не удалось определить получателя записей. Проверьте подключение и повторите."
    }</p>;
  }
  const recipient = state.recipient;
  if (!recipient) {
    return <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
      <p className="font-medium">Получатель записей не подключён</p>
      <p>Встроенная запись не будет доступна без бизнеса-получателя.</p>
    </div>;
  }
  return <div role="status" className="rounded-xl border border-border bg-muted/40 px-3 py-2 text-sm">
    <p>Получатель записей: <strong>{recipient.name}</strong></p>
    <p className="mt-1 text-muted-foreground">{!recipient.active
      ? "Бизнес неактивен. Записи недоступны."
      : recipient.inCurrentCabinet
        ? "Записи появятся в вашем разделе «Записи и заказы»."
        : "Записи появятся только в кабинете этого бизнеса, а не в вашем."}</p>
  </div>;
}
