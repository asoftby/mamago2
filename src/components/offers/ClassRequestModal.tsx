"use client";

/** Простая заявка на занятие: когда, сколько людей, телефон и имя. Попадает в «Мои записи». */
import { useEffect, useRef, useState } from "react";
import { ActivityTicketCard } from "@/components/activity/ActivityTicketCard";
import { BODY, DayTiles, HEADING, LABEL, PRIMARY, SheetDialog } from "@/components/activity/sheetUi";
import { FIELD, Stepper } from "@/components/event-page/BookingParticipantsField";
import { PhoneInputByMask } from "@/components/phone/PhoneInputByMask";
import { RequestSent } from "@/components/request/RequestSent";
import { BOOKING_MAX_ADULTS, BOOKING_MAX_CHILDREN } from "@/lib/booking/bookingParticipants";
import { addDaysLocal, getLocalDateKey } from "@/lib/date/localDateKey";
import type { ClassAudience } from "@/lib/offers/classDetailsFields";
import { cn } from "@/lib/utils";

const NEARBY_DAYS = 60;

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  offerId: string;
  title: string;
  imageUrl?: string | null;
  venue?: string | null;
  address?: string | null;
  priceLabel?: string | null;
  /** «Кого записывать» из визарда. */
  audience?: ClassAudience;
  /** День, выбранный в «Когда» на странице (yyyy-mm-dd). */
  initialDate?: string | null;
  isAuthenticated: boolean;
};

export function ClassRequestModal({
  open, onOpenChange, offerId, title, imageUrl, venue, address, priceLabel,
  audience = "ALL", initialDate = null, isAuthenticated,
}: Props) {
  // undefined — день не трогали, берём выбранный на странице.
  const [picked, setDate] = useState<string | null | undefined>(undefined);
  const date = picked === undefined ? initialDate : picked;
  const [children, setChildren] = useState(1);
  const [adults, setAdults] = useState(0);
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [comment, setComment] = useState("");
  const [commentOpen, setCommentOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<{ number: number | null } | null>(null);
  const inFlight = useRef(false);

  // Вошедшему подставляем имя и телефон из профиля.
  useEffect(() => {
    if (!open || !isAuthenticated) return;
    let cancelled = false;
    fetch("/api/public/bookings/camp-shift/prefill", { credentials: "include" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { user?: { displayName: string | null; phone: string | null } | null } | null) => {
        if (cancelled || !json?.user) return;
        setName((value) => value || json.user?.displayName || "");
        setPhone((value) => (value.length > 4 ? value : json.user?.phone || value));
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [open, isAuthenticated]);

  const today = getLocalDateKey();
  const days = Array.from({ length: NEARBY_DAYS }, (_, i) => addDaysLocal(today, i));

  function close(next: boolean) {
    if (!next && inFlight.current) return;
    if (!next) { setSent(null); setError(null); setDate(undefined); setComment(""); setCommentOpen(false); }
    onOpenChange(next);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (inFlight.current) return;
    if (adults + children === 0) return setError("Укажите, кто идёт");
    if (!/^\+\d{7,15}$/.test(phone) || (phone.startsWith("+375") && phone.length !== 13)) return setError("Введите телефон полностью");
    if (name.trim().length < 2) return setError("Введите имя");
    inFlight.current = true;
    setSending(true);
    setError(null);
    try {
      const res = await fetch("/api/public/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          publicationType: "OFFER",
          publicationId: offerId,
          requestedDate: date ?? undefined,
          adultsCount: audience === "ALL" ? adults : 0,
          childrenCount: children,
          customerName: name.trim(),
          customerPhone: phone,
          customerComment: comment.trim() || undefined,
        }),
      });
      const json = await res.json() as { error?: string; requestNumber?: number };
      if (!res.ok) setError(json.error ?? "Не удалось отправить заявку.");
      else setSent({ number: json.requestNumber ?? null });
    } catch {
      setError("Ошибка соединения. Попробуйте ещё раз.");
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  }

  return (
    <SheetDialog open={open} onOpenChange={close} title="Запись на занятие">
      <div className={BODY}>
        {sent ? null : <h2 className={HEADING}>Когда придёте?</h2>}
        <div className="mt-4">
          <ActivityTicketCard source={{ title, imageUrl: imageUrl ?? null, venue: venue ?? null, address: address ?? null, priceLabel: priceLabel ?? null }} />
        </div>
        {sent ? (
          <RequestSent requestNumber={sent.number} authenticated={isAuthenticated} onClose={() => close(false)} />
        ) : (
          <form onSubmit={submit} noValidate>
            <DayTiles options={days} value={date} onPick={(iso) => setDate(date === iso ? null : iso)} />
            <p className="mt-2 text-[14px] text-[#6F675F]">День — по желанию</p>
            <h3 className={LABEL}>Кто идёт?</h3>
            <Stepper label="Дети" of="детей" value={children} max={BOOKING_MAX_CHILDREN} onChange={setChildren} />
            {audience === "ALL" && <Stepper label="Взрослые" of="взрослых" value={adults} max={BOOKING_MAX_ADULTS} onChange={setAdults} />}
            <div className="space-y-2 pt-[22px]">
              <PhoneInputByMask valueE164={phone} onChangeE164={setPhone} aria-label="Телефон" className={FIELD} />
              <input type="text" placeholder="Ваше имя" aria-label="Ваше имя" autoComplete="name" className={FIELD} value={name} onChange={(e) => setName(e.target.value)} />
              {commentOpen ? (
                <textarea rows={3} autoFocus maxLength={500} placeholder="Вопросы организатору" aria-label="Комментарий" className={cn(FIELD, "h-auto resize-none py-3")} value={comment} onChange={(e) => setComment(e.target.value)} />
              ) : (
                <button type="button" onClick={() => setCommentOpen(true)} className="min-h-11 text-[16px] font-medium text-[#6F675F]">+ Комментарий</button>
              )}
            </div>
            {error ? <p role="alert" className="mt-3 rounded-2xl bg-[#FDECEA] px-4 py-3 text-sm font-semibold text-[#8C2A20]">{error}</p> : null}
            <button type="submit" disabled={sending} className={PRIMARY}>{sending ? "Отправляем…" : "Отправить заявку"}</button>
          </form>
        )}
      </div>
    </SheetDialog>
  );
}
