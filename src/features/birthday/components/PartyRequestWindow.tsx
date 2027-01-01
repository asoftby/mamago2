"use client";

import * as React from "react";
import { PRIMARY } from "@/components/activity/sheetUi";
import type { ActivityTicketSource } from "@/components/activity/ActivityTicketCard";
import { BookingWindow, CommentField, ContactFields, FIELD, FIELD_ERROR, NOTE, PHONE_ERROR, isBookingPhone } from "@/components/request/bookingForm";
import { RequestSent } from "@/components/request/RequestSent";
import { DatePicker } from "@/components/ui/date-picker";
import { useAuthMe } from "@/lib/auth/useAuthMe";
import { getLocalDateKey } from "@/lib/date/localDateKey";
import { cn } from "@/lib/utils";

const formatDate = (iso: string) => new Date(iso + "T12:00:00Z").toLocaleDateString("ru-RU", {
  day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
});

/** Отдельная заявка исполнителю: дата, телефон, имя, комментарий. */
export function PartyRequestWindow({ open, onOpenChange, offerId, ticket }: {
  open: boolean; onOpenChange: (open: boolean) => void; offerId: string; ticket: ActivityTicketSource;
}) {
  const { isAuthenticated } = useAuthMe();
  const [date, setDate] = React.useState("");
  const [calendar, setCalendar] = React.useState(false);
  const [phone, setPhone] = React.useState("");
  const [name, setName] = React.useState("");
  const [comment, setComment] = React.useState("");
  const [checked, setChecked] = React.useState(false);
  const [sending, setSending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [sent, setSent] = React.useState<{ requestNumber: number | null } | null>(null);
  const inFlight = React.useRef(false);

  React.useEffect(() => {
    if (!open || !isAuthenticated) return;
    let active = true;
    fetch("/api/public/bookings/camp-shift/prefill", { credentials: "include" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { user?: { displayName: string | null; phone: string | null } | null } | null) => {
        if (!active || !json?.user) return;
        setName((current) => current || json.user?.displayName || "");
        setPhone((current) => (current.length > 4 ? current : json.user?.phone || current));
      })
      .catch(() => { /* Prefill is optional. */ });
    return () => { active = false; };
  }, [open, isAuthenticated]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setChecked(true);
    if (!date || !name.trim() || !isBookingPhone(phone) || inFlight.current) return;
    inFlight.current = true;
    setSending(true);
    setError(null);
    try {
      const res = await fetch("/api/public/bookings", {
        method: "POST", headers: { "Content-Type": "application/json" }, credentials: "include",
        body: JSON.stringify({
          publicationType: "OFFER", publicationId: offerId, requestedDate: date,
          customerName: name.trim(), customerPhone: phone, customerComment: comment.trim() || undefined,
        }),
      });
      const json = await res.json() as { error?: string; requestNumber?: number };
      if (!res.ok) { setError(json.error ?? "Не удалось отправить заявку."); return; }
      setSent({ requestNumber: typeof json.requestNumber === "number" ? json.requestNumber : null });
    } catch {
      setError("Ошибка соединения. Попробуйте ещё раз.");
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  }

  return (
    <BookingWindow open={open} onOpenChange={onOpenChange} title="Заказать отдельно" heading="Заказать отдельно" ticket={ticket}>
      {sent ? (
        <RequestSent requestNumber={sent.requestNumber} authenticated={isAuthenticated} onClose={() => onOpenChange(false)} />
      ) : (
        <form onSubmit={submit} noValidate className="space-y-2 pt-[22px]">
          {calendar ? (
            <DatePicker value={date ? new Date(date + "T00:00:00") : null} disablePast
              onDateChange={(next) => { if (next) { setDate(getLocalDateKey(next)); setCalendar(false); } }} />
          ) : (
            <button type="button" onClick={() => setCalendar(true)} className={cn(FIELD, "text-left", !date && "text-[#6F675F]")}>
              {date ? formatDate(date) : "Дата праздника"}
            </button>
          )}
          {checked && !date ? <p role="alert" className={FIELD_ERROR}>Выберите дату</p> : null}
          <ContactFields phone={phone} onPhone={setPhone}
            phoneError={checked && !isBookingPhone(phone) ? PHONE_ERROR : undefined}
            name={{ value: name, onChange: (event) => setName(event.target.value) }}
            nameError={checked && !name.trim() ? "Укажите имя" : undefined} />
          <CommentField placeholder="Сколько детей, адрес, пожелания" value={comment}
            onChange={(event) => setComment(event.target.value)} />
          {error ? <p role="alert" className="rounded-2xl bg-[#FDECEA] px-4 py-3 text-sm font-semibold text-[#8C2A20]">{error}</p> : null}
          <button type="submit" disabled={sending} className={PRIMARY}>{sending ? "Отправляем…" : "Отправить заявку"}</button>
          <p className={NOTE}>Исполнитель свяжется для подтверждения</p>
        </form>
      )}
    </BookingWindow>
  );
}
