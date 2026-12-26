"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ActivityTicketCard } from "@/components/activity/ActivityTicketCard";
import { BODY, DayTiles, HEADING, LABEL, PILL, PRIMARY, SheetDialog, choice } from "@/components/activity/sheetUi";
import { RS, RsSuccess } from "@/components/request/requestSheetKit";
import { cn } from "@/lib/utils";
import { restrictPlanBookingSlots, type PlanBookingOccurrence } from "@/lib/event/planBookingOccurrence";
import type { EventSimpleBookingData, EventBookingSlot } from "@/lib/event/eventPageTypes";
import { BookingParticipantsField, FIELD, type ProfileChild } from "./BookingParticipantsField";
import { getEventSeatError, type EventSeatAvailability } from "@/lib/booking/eventSeatPolicy";
import {
  INITIAL_PARTICIPANTS_DRAFT,
  participantsDraftToPayload,
  participantsForSeatMode,
  validateParticipantsDraft,
  totalChildren,
  type ParticipantsDraft,
} from "./participantsDraft";

/* ─────────────── validation ─────────────── */
const schema = z.object({
  customerName: z.string().min(2, "Введите имя (минимум 2 символа)").max(120),
  customerPhone: z
    .string()
    .min(7, "Введите телефон")
    .max(30)
    .regex(/^\+?[\d\s\-().]{7,30}$/, "Некорректный формат"),
  comment: z.string().max(500),
});
type FormValues = z.infer<typeof schema>;
type Phase = "form" | "submitting" | "success" | "error";

/* ─────────────── helpers ─────────────── */
function slotTimeLabel(slot: EventBookingSlot) {
  return slot.endTime ? `${slot.startTime}–${slot.endTime}` : slot.startTime;
}

/** Остаток мест показываем, только когда их мало. */
const FEW_SEATS = 5;

type SlotSeats = Record<string, EventSeatAvailability>;

/* ─────────────── main component ─────────────── */
type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  eventTitle: string;
  eventCategory?: string;
  priceLabel?: string;
  /** Постер и площадка для карточки с названием в шапке окна (как в окне «Сохранить»). */
  eventImageUrl?: string | null;
  eventVenue?: string | null;
  booking: EventSimpleBookingData;
  planItemId?: string;
  planOccurrence?: PlanBookingOccurrence;
  initialSessionId?: string | null;
  isAuthenticated?: boolean;
  onBooked?: (bookingId: string) => void;
};

export function EventSimpleBookingModal({
  open, onOpenChange,
  eventTitle, priceLabel, eventImageUrl, eventVenue,
  booking, planItemId, planOccurrence, initialSessionId, isAuthenticated = false, onBooked,
}: Props) {
  const slots = useMemo(() => restrictPlanBookingSlots(booking.slots ?? [], planOccurrence), [booking.slots, planOccurrence]);
  const occurrenceUnavailable = Boolean(planOccurrence && booking.slots?.length && slots.length === 0);
  // «Оставить заявку»: заявка на участие без выбора времени — другие слова, чем у записи на слот.
  const isRequest = booking.label === "Оставить заявку";
  const isPrebooking = booking.label === "Предварительная запись";
  const dates = useMemo(() => [...new Set(slots.map((slot) => slot.isoDate))].sort(), [slots]);

  const [phase, setPhase]       = useState<Phase>("form");
  const [apiError, setApiError] = useState<string | null>(null);
  const [createdRequestNumber, setCreatedRequestNumber] = useState<number | null>(null);
  const [dateId, setDateId] = useState("");
  const [timeId, setTimeId] = useState("");
  const [participantsDraft, setParticipants] = useState<ParticipantsDraft>(INITIAL_PARTICIPANTS_DRAFT);
  const [participantErrors, setParticipantErrors] = useState<Record<string, string>>({});
  const [seatsBySlot, setSeatsBySlot] = useState<SlotSeats>({});
  const [profile, setProfile] = useState<ProfileChild[]>([]);
  const [commentOpen, setCommentOpen] = useState(false);
  const errorRef = useRef<HTMLParagraphElement | null>(null);
  const contactRef = useRef<HTMLDivElement | null>(null);
  const inFlight = useRef(false);
  const initialSlot = slots.find((slot) => slot.id === initialSessionId);

  const selectedDate = [dateId, initialSlot?.isoDate].find((iso) => iso && dates.includes(iso)) ?? dates[0] ?? null;
  const daySlots = slots.filter((slot) => slot.isoDate === selectedDate);
  const selectedSlot = daySlots.find((slot) => slot.id === (timeId || initialSlot?.id)) ?? daySlots[0];

  const selectedSeats = selectedSlot ? seatsBySlot[selectedSlot.id] : undefined;
  const seatMode = selectedSeats?.mode ?? booking.seatMode ?? "ALL";
  // Normalize before rendering, validation and POST, including a late availability response.
  const participants = participantsForSeatMode(participantsDraft, seatMode);
  useEffect(() => {
    if (seatMode === "CHILDREN") setParticipants((draft) => participantsForSeatMode(draft, seatMode));
  }, [seatMode]);
  const childrenCount = totalChildren(participants);
  const seatError = getEventSeatError(selectedSeats, participants.adults, childrenCount, seatMode);
  // Advisory UX; transactional write remains authoritative.
  const valid = !occurrenceUnavailable && (slots.length === 0 || Boolean(selectedSlot)) && !seatError;

  // Fetch advisory availability when the booking sheet opens, not during page view.
  const hasBookableSlots = slots.length > 0;
  useEffect(() => {
    if (!open || !hasBookableSlots) return;
    // Do not abort the request during sheet cleanup: a development AbortError
    // can surface in the React overlay. Ignore results after closing instead.
    let cancelled = false;
    fetch(`/api/public/events/${encodeURIComponent(booking.activityId)}/slot-availability`, {
      cache: "no-store",
    })
      .then((response) => response.ok
        ? response.json() as Promise<{ slots?: SlotSeats }>
        : null)
      .then((body) => {
        if (!cancelled && body?.slots) {
          setSeatsBySlot(body.slots);
        }
      })
      .catch(() => {
        // The booking write API still validates capacity if this read fails.
      });
    return () => {
      cancelled = true;
    };
  }, [open, hasBookableSlots, booking.activityId]);

  const { register, handleSubmit, formState: { errors }, reset, getValues, setValue } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { customerName: "", customerPhone: "", comment: "" },
  });

  // Вошедшему подставляем имя и телефон из профиля и показываем его детей.
  useEffect(() => {
    if (!open || !isAuthenticated) return;
    let cancelled = false;
    fetch("/api/public/bookings/camp-shift/prefill", { credentials: "include" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { user?: { displayName: string | null; phone: string | null } | null; children?: ProfileChild[] } | null) => {
        if (cancelled || !json) return;
        setProfile(json.children ?? []);
        if (json.user?.displayName && !getValues("customerName")) setValue("customerName", json.user.displayName);
        if (json.user?.phone && !getValues("customerPhone")) setValue("customerPhone", json.user.phone);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open, isAuthenticated, getValues, setValue]);

  useEffect(() => {
    if (apiError) {
      errorRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      errorRef.current?.focus({ preventScroll: true });
    }
  }, [apiError]);
  useEffect(() => {
    if (errors.customerName || errors.customerPhone) {
      contactRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [errors.customerName, errors.customerPhone]);

  async function onSubmit(values: FormValues) {
    if (!valid || inFlight.current) return;
    const childErrors = validateParticipantsDraft(participants);
    setParticipantErrors(childErrors);
    if (Object.keys(childErrors).length > 0) return;
    inFlight.current = true;
    setPhase("submitting");
    setApiError(null);
    try {
      const res = await fetch("/api/public/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          publicationType: "EVENT",
          publicationId: booking.activityId,
          ...(planItemId ? { planItemId } : {}),
          selectedSessionId: selectedSlot?.startTime ? selectedSlot.id : undefined,
          requestedDate: selectedSlot?.isoDate ?? booking.date,
          requestedTime: selectedSlot?.startTime || booking.time,
          customerName: values.customerName.trim(),
          customerPhone: values.customerPhone.trim(),
          customerComment: values.comment.trim() || undefined,
          ...participantsDraftToPayload(participants),
        }),
      });
      const json = await res.json() as { error?: string; id?: string; requestNumber?: number };
      if (!res.ok) { setApiError(json.error ?? "Не удалось отправить заявку."); setPhase("error"); return; }
      setCreatedRequestNumber(typeof json.requestNumber === "number" ? json.requestNumber : null);
      setPhase("success");
      if (json.id) onBooked?.(json.id);
    } catch {
      setApiError("Ошибка соединения. Попробуйте ещё раз.");
      setPhase("error");
    } finally {
      inFlight.current = false;
    }
  }

  function handleClose(val: boolean) {
    if (!val && inFlight.current) return;
    if (!val) {
      reset(); setPhase("form"); setApiError(null); setCreatedRequestNumber(null);
      setDateId("");
      setTimeId("");
      setParticipants(INITIAL_PARTICIPANTS_DRAFT);
      setParticipantErrors({});
      setCommentOpen(false);
      // Never show an outdated seat count when the sheet is reopened.
      setSeatsBySlot({});
    }
    onOpenChange(val);
  }

  const submitting = phase === "submitting";
  const nobody = participants.adults + childrenCount === 0;
  const heading = phase === "success" ? "Заявка получена"
    : dates.length > 0 ? "Когда идём?"
    : isRequest ? "Оставить заявку" : isPrebooking ? "Предварительная запись" : "Записаться";
  const action = submitting ? "Отправляем…"
    : nobody ? "Выберите, кто идёт"
    : isRequest || isPrebooking ? "Отправить заявку" : "Записаться";
  const seatsLeft = !selectedSeats ? null
    : seatMode === "SEPARATE" ? Math.min(selectedSeats.adultsRemaining ?? 0, selectedSeats.childrenRemaining ?? 0)
    : selectedSeats.remaining;
  const seatsText = !selectedSeats || seatsLeft === null || seatsLeft > FEW_SEATS ? null
    : seatMode === "SEPARATE" ? `Свободно: взрослых мест — ${selectedSeats.adultsRemaining ?? 0}, детских — ${selectedSeats.childrenRemaining ?? 0}`
    : `Свободных мест: ${selectedSeats.remaining}`;

  return (
    <SheetDialog open={open} onOpenChange={handleClose} title={isRequest ? "Оставить заявку" : "Запись на событие"}>
      <div className={BODY}>
        <h2 className={HEADING}>{heading}</h2>
        <div className="mt-4">
          <ActivityTicketCard source={{ title: eventTitle, imageUrl: eventImageUrl ?? null, venue: eventVenue ?? null, priceLabel: priceLabel ?? null }} />
        </div>
        {phase === "success" ? (
          <RsSuccess
            title="Заявка принята"
            text="Она ожидает подтверждения организатора. Это ещё не подтверждённая бронь."
          >
            {createdRequestNumber !== null && (
              <p className="my-3 text-center text-sm text-stone-600">
                <span className="font-semibold">Заявка № {createdRequestNumber}</span>
              </p>
            )}
            {isAuthenticated ? (
              <Link href="/me/bookings" className="mb-3 inline-flex min-h-12 w-full items-center justify-center rounded-full bg-stone-900 text-[15px] font-semibold text-white">
                Мои записи
              </Link>
            ) : (
              <p className="mb-3 text-center text-sm text-stone-600">
                Заявка создана без входа в аккаунт, поэтому она не появится в плане, в «Моих записях» и на странице события. Сохраните номер заявки — организатор свяжется с вами по телефону. Чтобы будущие записи отображались в плане и на странице события, войдите в аккаунт перед записью.
              </p>
            )}
            <button type="button" onClick={() => handleClose(false)} className="inline-flex min-h-12 w-full items-center justify-center rounded-full border text-[15px] font-semibold" style={{ borderColor: RS.line2 }}>
              Закрыть
            </button>
          </RsSuccess>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} noValidate>
            {occurrenceUnavailable && <p role="alert" className="mt-4 text-sm text-red-700">На выбранную дату или время запись недоступна. Выберите другое событие или измените дату в плане.</p>}
            {dates.length > 0 ? (
              <DayTiles options={dates} value={selectedDate}
                onPick={(iso) => { setDateId(iso); setTimeId(slots.find((slot) => slot.isoDate === iso)?.id ?? ""); }} />
            ) : null}
            {selectedSlot?.startTime ? (
              <>
                <h3 className={LABEL}>Сеанс</h3>
                <div role="group" aria-label="Сеанс" className="flex flex-wrap gap-2.5">
                  {daySlots.map((slot) => (
                    <button key={slot.id} type="button" aria-pressed={slot.id === selectedSlot.id} onClick={() => setTimeId(slot.id)}
                      className={cn(choice(slot.id === selectedSlot.id), PILL)}>
                      {slotTimeLabel(slot)}
                    </button>
                  ))}
                </div>
              </>
            ) : null}
            {seatsText ? <p role="status" className="mt-2 text-[14px] font-medium text-[#5C544B]">{seatsText}</p> : null}

            <BookingParticipantsField
              value={participants}
              onChange={setParticipants}
              profile={profile}
              ageRule={booking.ageRule ?? null}
              errors={participantErrors}
              seatMode={seatMode}
            />
            {seatError && !nobody ? <p role="alert" className="mt-3 rounded-2xl bg-red-50 p-3 text-sm font-semibold text-red-700">{seatError}</p> : null}

            <div ref={contactRef} className="space-y-2 pt-[22px]">
              <input type="tel" inputMode="tel" placeholder="Телефон" aria-label="Телефон" autoComplete="tel" aria-invalid={!!errors.customerPhone} className={FIELD} {...register("customerPhone")} />
              {errors.customerPhone ? <p role="alert" className="text-[13px] font-semibold text-red-700">{errors.customerPhone.message}</p> : null}
              <input type="text" placeholder="Ваше имя" aria-label="Ваше имя" autoComplete="name" aria-invalid={!!errors.customerName} className={FIELD} {...register("customerName")} />
              {errors.customerName ? <p role="alert" className="text-[13px] font-semibold text-red-700">{errors.customerName.message}</p> : null}
              {commentOpen ? (
                <textarea rows={3} autoFocus maxLength={500} placeholder="Вопросы организатору" aria-label="Комментарий" className={cn(FIELD, "h-auto resize-none py-3")} {...register("comment")} />
              ) : (
                <button type="button" onClick={() => setCommentOpen(true)} className="min-h-11 text-[16px] font-medium text-[#6F675F]">+ Комментарий</button>
              )}
            </div>

            {apiError ? <p ref={errorRef} tabIndex={-1} role="alert" className="mt-3 rounded-2xl bg-[#FDECEA] px-4 py-3 text-sm font-semibold text-[#8C2A20]">{apiError}</p> : null}
            <button type="submit" disabled={!valid || submitting} className={PRIMARY}>{action}</button>
            <p className="mt-2 text-center text-[13px] text-[#6F675F]">Организатор свяжется для подтверждения</p>
          </form>
        )}
      </div>
    </SheetDialog>
  );
}
