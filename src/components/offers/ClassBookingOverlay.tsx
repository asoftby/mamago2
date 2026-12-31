"use client";

import { DayTiles, LABEL, PILL, PRIMARY, choice } from "@/components/activity/sheetUi";
import { BookingWindow, ContactFields, FIELD, PHONE_ERROR, Stepper, isBookingPhone } from "@/components/request/bookingForm";
import { RequestSent } from "@/components/request/RequestSent";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { PriceItem } from "@/lib/priceItems";
import { cn } from "@/lib/utils";
import { ClassTariffChoice } from "./class-card/ClassTariffChoice";

type ClassSlot = {
  startsAt: string;
  endsAt: string;
  remainingSeats: number | null;
};
type ClassGroup = { id: string; title: string; tariffs: Array<PriceItem & { periodDays?: number | null; freeTrial?: boolean }>; slots: ClassSlot[] };
type SlotsResponse = { slots?: ClassSlot[]; groups?: ClassGroup[]; error?: string };
type BookingResponse = { bookingId?: string; requestNumber?: number; status?: string; holdUntil?: string; error?: string };
type PublicBookingOption = {
  id: string; title: string; mode: "INCLUDED" | "OPTIONAL"; priceByn: string;
};
type OptionsResponse = { options?: PublicBookingOption[]; durationOptionsMinutes?: number[]; error?: string };
type PriceQuoteResponse = { quote?: {
  status: "FIXED" | "QUOTE_REQUIRED"; totalByn: string | null;
  extension?: { hours: number; amountByn: string; discountPercent: number } | null;
  options: Array<{ id: string; title: string; amountByn: string }>;
}; error?: string };
type PrefillResponse = {
  authenticated: boolean;
  user: { displayName: string | null; email: string | null; phone: string | null; phoneVerified: boolean } | null;
  children: Array<{ id: string; name: string | null; age: number | null }>;
};

const minskDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Minsk" });
const dayKey = (iso: string) => minskDay.format(new Date(iso));
const timeFormatter = new Intl.DateTimeFormat("ru-RU", {
  timeZone: "Europe/Minsk", hour: "2-digit", minute: "2-digit", hour12: false,
});

/** «25 BYN / занятие»: a bare number gets its currency; free text is shown as entered. */
export function classTariffPriceLabel(price: string | number | null | undefined, unit?: string | null): string {
  const raw = String(price ?? "").trim();
  const amount = /^\d+([.,]\d{1,2})?$/.test(raw) ? `${raw} BYN` : raw;
  const per = unit?.trim();
  return per ? `${amount} / ${per}` : amount;
}

export function ClassBookingOverlay({ open, onOpenChange, offerId, offerTitle, tariffs = [], initialGroupId = "", onRequestInstead }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  offerId: string;
  offerTitle: string;
  tariffs?: PriceItem[];
  /** Группа, из панели которой открыли окно. */
  initialGroupId?: string;
  onRequestInstead?: () => void;
}) {
  const [slots, setSlots] = useState<ClassSlot[]>([]);
  const [groups, setGroups] = useState<ClassGroup[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState("");
  const [selectedTariffId, setSelectedTariffId] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [seats, setSeats] = useState(1);
  const [pickedDay, setPickedDay] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [bookingId, setBookingId] = useState<string | null>(null);
  const [requestNumber, setRequestNumber] = useState<number | null>(null);
  const [bookingStatus, setBookingStatus] = useState("NEW");
  const [bookingHoldUntil, setBookingHoldUntil] = useState<string | null>(null);
  const [children, setChildren] = useState<PrefillResponse["children"]>([]);
  // null = unknown (prefill failed): the reserve route may still attach the account, so keep the cabinet link.
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [selectedChildId, setSelectedChildId] = useState("");
  const [refresh, setRefresh] = useState(0);
  // Reuse the same token for network retries of an identical intent. Any
  // change in attendee details, date, tariff or extras produces a fresh token.
  const pendingIntentRef = useRef<{ signature: string; key: string } | null>(null);
  const [bookingOptions, setBookingOptions] = useState<PublicBookingOption[]>([]);
  const [selectedOptionIds, setSelectedOptionIds] = useState<string[]>([]);
  const [durationOptions, setDurationOptions] = useState<number[]>([]);
  const [durationMinutes, setDurationMinutes] = useState<number | null>(null);
  const [optionsLoading, setOptionsLoading] = useState(false);
  const [optionsError, setOptionsError] = useState<string | null>(null);
  const [priceQuote, setPriceQuote] = useState<PriceQuoteResponse["quote"] | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);

  useEffect(() => {
    if (open) { setSelectedGroupId(initialGroupId); setSelectedTariffId(""); }
  }, [open, initialGroupId]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const from = new Date();
    const to = new Date(from.getTime() + 30 * 86_400_000);
    const params = new URLSearchParams({ from: from.toISOString(), to: to.toISOString(), seats: String(seats) });
    if (durationMinutes !== null && durationOptions.length > 1) {
      params.set("durationMinutes", String(durationMinutes));
    }
    // Defer state updates into the asynchronous request, and cancel stale responses.
    void (async () => {
      try {
        const response = await fetch(`/api/public/offers/${encodeURIComponent(offerId)}/slots?${params}`, {
          signal: controller.signal,
        });
        const data = await response.json() as SlotsResponse;
        if (!response.ok) throw new Error(data.error || "Не удалось загрузить расписание");
        if (controller.signal.aborted) return;
        setSlots(data.slots ?? []);
        setGroups(data.groups ?? []);
        setSelected((previous) => (data.slots ?? []).some((slot) => slot.startsAt === previous) ? previous : null);
        setError(null);
      } catch (reason) {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : "Не удалось загрузить расписание");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [open, offerId, seats, durationMinutes, durationOptions.length, refresh]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    void fetch("/api/public/bookings/camp-shift/prefill", {
      signal: controller.signal, credentials: "include", cache: "no-store",
    }).then(async (response) => {
      if (!response.ok) return;
      const data = await response.json() as PrefillResponse;
      if (controller.signal.aborted) return;
      setAuthenticated(Boolean(data.authenticated));
      setChildren(data.children ?? []);
      setSelectedChildId(data.children?.length === 1 ? data.children[0].id : "");
      if (data.user?.displayName) setName((previous) => previous || data.user!.displayName || "");
      if (data.user?.email) setEmail((previous) => previous || data.user!.email || "");
      if (data.user?.phoneVerified && data.user.phone) setPhone((previous) => previous || data.user!.phone || "");
    }).catch(() => undefined);
    return () => controller.abort();
  }, [open]);

  const group = groups.find((item) => item.id === selectedGroupId) ?? null;
  const shownTariffs = group ? group.tariffs : groups.length > 0 ? [] : tariffs;
  const visibleSlots = group ? group.slots : groups.length > 0 ? [] : slots;
  const chosen = useMemo(() => visibleSlots.find((slot) => slot.startsAt === selected) ?? null, [visibleSlots, selected]);
  const day = chosen ? dayKey(chosen.startsAt)
    : visibleSlots.some((slot) => dayKey(slot.startsAt) === pickedDay) ? pickedDay : null;
  // Group slots appear only after a group is chosen: do not report «no classes» before that.
  const awaitingGroup = groups.length > 0 && !group;
  const submitHint = loading || submitting ? null
    : awaitingGroup ? "Выберите группу"
      : shownTariffs.length > 0 && !selectedTariffId ? "Выберите тариф"
        : !chosen && visibleSlots.length > 0 ? "Выберите дату и время"
          : !isBookingPhone(phone) ? PHONE_ERROR
            : null;

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setOptionsLoading(true);
    setOptionsError(null);
    void fetch(`/api/public/offers/${encodeURIComponent(offerId)}/price-quote`,
      { signal: controller.signal, cache: "no-store" }).then(async response => {
        const json = await response.json() as OptionsResponse;
        if (!response.ok) throw new Error(json.error ?? "Не удалось загрузить допуслуги");
        if (controller.signal.aborted) return;
        setBookingOptions(json.options ?? []);
        setSelectedOptionIds([]);
        const durations = json.durationOptionsMinutes ?? [];
        setDurationOptions(durations);
        setDurationMinutes(durations[0] ?? null);
      }).catch(error => {
        if (!controller.signal.aborted) {
          setBookingOptions([]);
          setOptionsError(error instanceof Error ? error.message : "Ошибка загрузки допуслуг");
        }
      }).finally(() => {
        if (!controller.signal.aborted) setOptionsLoading(false);
      });
    return () => controller.abort();
  }, [open, offerId]);

  // Price preview is never a booking. The reservation endpoint revalidates
  // the selected IDs and all amounts under its own transaction.
  useEffect(() => {
    if (!open || !chosen || (groups.length > 0 && !selectedGroupId) ||
        (shownTariffs.length > 0 && !selectedTariffId) || optionsLoading || optionsError) {
      setPriceQuote(null); setQuoteLoading(false); setQuoteError(null);
      return;
    }
    const controller = new AbortController();
    setQuoteLoading(true);
    setPriceQuote(null);
    setQuoteError(null);
    void fetch(`/api/public/offers/${encodeURIComponent(offerId)}/price-quote`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        startsAt: chosen.startsAt, endsAt: chosen.endsAt, seats,
        ...(selectedGroupId ? { classGroupId: selectedGroupId } : {}),
        ...(selectedTariffId ? { classTariffId: selectedTariffId } : {}),
        selectedOptionIds,
      }),
      signal: controller.signal,
    }).then(async response => {
      const json = await response.json() as PriceQuoteResponse;
      if (!response.ok || !json.quote) throw new Error(json.error ?? "Не удалось рассчитать стоимость");
      if (!controller.signal.aborted) setPriceQuote(json.quote);
    }).catch(error => {
      if (!controller.signal.aborted) setQuoteError(
        error instanceof Error ? error.message : "Не удалось рассчитать стоимость");
    }).finally(() => {
      if (!controller.signal.aborted) setQuoteLoading(false);
    });
    return () => controller.abort();
  }, [open, offerId, chosen?.startsAt, chosen?.endsAt, seats, selectedGroupId,
    selectedTariffId, selectedOptionIds, optionsLoading, optionsError, groups.length, shownTariffs.length]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!chosen || submitting || quoteLoading || !priceQuote || optionsLoading || optionsError) return;
    setSubmitting(true);
    setError(null);
    try {
      const intent = {
          startsAt: chosen.startsAt, endsAt: chosen.endsAt,          ...(selectedGroupId ? { classGroupId: selectedGroupId } : {}),
          ...(selectedTariffId ? { classTariffId: selectedTariffId } : {}),
          selectedOptionIds,
          seats, customerName: name.trim(), customerPhone: phone.trim(),
          ...(email.trim() ? { customerEmail: email.trim() } : {}),
          ...(seats === 1 && selectedChildId ? { childId: selectedChildId } : {}),
      };
      const signature = JSON.stringify(intent);
      if (!pendingIntentRef.current || pendingIntentRef.current.signature !== signature) {
        pendingIntentRef.current = { signature, key: crypto.randomUUID() };
      }
      const response = await fetch(`/api/public/offers/${encodeURIComponent(offerId)}/reserve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...intent, idempotencyKey: pendingIntentRef.current.key }),
      });
      const result = await response.json() as BookingResponse;
      if (!response.ok) {
        if (response.status === 409) setRefresh((n) => n + 1);
        throw new Error(result.error || "Не получилось отправить заявку");
      }
      if (!result.bookingId) throw new Error("Не удалось получить номер заявки");
      pendingIntentRef.current = null;
      setBookingId(result.bookingId);
      setRequestNumber(typeof result.requestNumber === "number" ? result.requestNumber : null);
      setBookingStatus(result.status ?? "NEW");
      setBookingHoldUntil(result.holdUntil ?? null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось отправить заявку");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <BookingWindow
      open={open}
      onOpenChange={(next) => {
        if (!next) { setBookingId(null); setRequestNumber(null); setBookingStatus("NEW"); setBookingHoldUntil(null); setSelected(null); setError(null); pendingIntentRef.current = null; }
        else setLoading(true);
        onOpenChange(next);
      }}
      title="Запись на занятие"
      heading={bookingId ? null : "Когда идём?"}
      ticket={{ title: offerTitle }}
    >
      {bookingId ? (
        <RequestSent requestNumber={requestNumber} authenticated={authenticated !== false} onClose={() => onOpenChange(false)}
          title={bookingStatus === "CONFIRMED" ? "Запись подтверждена" : bookingStatus === "NEW" ? "Заявка отправлена" : "Состояние заявки обновлено"}
          text={bookingStatus === "NEW" && bookingHoldUntil && new Date(bookingHoldUntil) > new Date()
            ? "Место временно удерживается. Дождитесь подтверждения организатора."
            : bookingStatus === "NEW" ? "Время удержания истекло. Проверьте состояние бронирования."
            : bookingStatus === "CONFIRMED" ? "Организатор подтвердил вашу запись."
            : "Повторная отправка не создала новую заявку. Проверьте её текущий статус в личном кабинете."} />
      ) : (
        <form onSubmit={(event) => void submit(event)} className="space-y-4 pt-4">
          <Stepper label="Количество детей / мест" of="мест" min={1} max={20} value={seats}
            onChange={(value) => { setSeats(value); setLoading(true); }} />
          {seats === 1 && children.length > 0 && (
            <fieldset>
              <legend className={LABEL}>Кто идёт?</legend>
              <div className="flex flex-wrap gap-2">
                {children.map((child) => {
                  const on = selectedChildId === child.id;
                  return (
                    <button key={child.id} type="button" aria-pressed={on} onClick={() => setSelectedChildId(on ? "" : child.id)}
                      className={cn(PILL, choice(on))}>{child.name || "Ребёнок"}</button>
                  );
                })}
              </div>
            </fieldset>
          )}
          {groups.length > 0 && (
            <div className="space-y-2">
              <label htmlFor="class-group" className={LABEL}>Группа</label>
              <select id="class-group" required value={selectedGroupId}
                onChange={(event) => { setSelectedGroupId(event.target.value); setSelectedTariffId(""); setSelected(null); }}
                className={FIELD}>
                <option value="">Выберите группу</option>
                {groups.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
              </select>
            </div>
          )}
          {shownTariffs.length > 0 && (
            <ClassTariffChoice key={selectedGroupId} value={selectedTariffId} onChange={setSelectedTariffId}
              tariffs={shownTariffs.map((tariff) => ({
                id: tariff.id, label: tariff.label, price: classTariffPriceLabel(tariff.price, tariff.unit),
                freeTrial: "freeTrial" in tariff && tariff.freeTrial === true,
              }))} />
          )}
          {durationOptions.length > 1 && (
            <div className="space-y-2">
              <label className={LABEL} htmlFor="class-booking-duration">
                Продолжительность услуги
              </label>
              <select id="class-booking-duration" className={FIELD}
                value={durationMinutes ?? durationOptions[0]}
                onChange={event => {
                  setDurationMinutes(Number(event.target.value)); setSelected(null);
                  setLoading(true); setPriceQuote(null);
                }}>
                {durationOptions.map((minutes, index) => (
                  <option key={minutes} value={minutes}>
                    {minutes} мин{index > 0 ? ` · +${index} ч` : " · базовая"}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">
                Продление оплачивается по тарифу организатора. Доступность времени пересчитывается.
              </p>
            </div>
          )}
          {(optionsLoading || optionsError || bookingOptions.length > 0) && <fieldset className="space-y-2">
            <legend className={LABEL}>Что входит и дополнительные услуги</legend>
            {optionsLoading && <p role="status" className="text-sm text-muted-foreground">Загружаем допуслуги…</p>}
            {optionsError && <p role="alert" className="text-sm text-destructive">{optionsError}</p>}
            {bookingOptions.map(option => (
              <label key={option.id} className="flex min-h-14 items-center gap-3 rounded-2xl bg-[#F6F1E9] px-4 py-3 has-[:checked]:bg-[#FFE8DC]">
                <input type="checkbox" className="size-5 shrink-0 accent-[#EF8759]" checked={option.mode === "INCLUDED" ||
                  selectedOptionIds.includes(option.id)}
                  disabled={option.mode === "INCLUDED" || submitting || optionsLoading}
                  onChange={e => setSelectedOptionIds(old =>
                    e.target.checked ? [...old, option.id] : old.filter(id => id !== option.id))} />
                <span className="flex-1 text-sm">
                  {option.title}
                  {option.mode === "INCLUDED" &&
                    <span className="block text-xs text-muted-foreground">Уже включено</span>}
                </span>
                <span className="text-sm">
                  {option.mode === "INCLUDED" ? "Включено" : `+${option.priceByn} BYN`}
                </span>
              </label>
            ))}
          </fieldset>}
          <fieldset className="space-y-2">
            <legend className={LABEL}>Дата и время (Минск)</legend>
            {loading && <p role="status" className="text-sm text-muted-foreground">Загружаем расписание…</p>}
            {!loading && awaitingGroup && !error && (
              <p className="text-sm text-muted-foreground">Выберите группу, чтобы увидеть её расписание.</p>
            )}
            {!loading && !awaitingGroup && visibleSlots.length === 0 && !error && (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">Пока нет доступных занятий на ближайшие 30 дней.</p>
                {onRequestInstead && (
                  <Button type="button" variant="ghost" className="h-12 w-full rounded-full bg-[#F6F1E9]" onClick={onRequestInstead}>
                    Отправить запрос на запись организатору
                  </Button>
                )}
              </div>
            )}
            {visibleSlots.length > 0 && (
              <DayTiles options={[...new Set(visibleSlots.map((slot) => dayKey(slot.startsAt)))]} value={day}
                onPick={(iso) => {
                  const slotsOfDay = visibleSlots.filter((slot) => dayKey(slot.startsAt) === iso);
                  setPickedDay(iso);
                  setSelected(slotsOfDay.length === 1 ? slotsOfDay[0].startsAt : null);
                }} />
            )}
            {day ? (
              <div role="group" aria-label="Сеанс" className="flex flex-wrap gap-2.5 pt-2">
                {visibleSlots.filter((slot) => dayKey(slot.startsAt) === day).map((slot) => (
                  <button key={slot.startsAt} type="button" aria-pressed={selected === slot.startsAt} onClick={() => setSelected(slot.startsAt)}
                    className={cn(PILL, choice(selected === slot.startsAt))}>{timeFormatter.format(new Date(slot.startsAt))}</button>
                ))}
              </div>
            ) : null}
            {chosen && chosen.remainingSeats !== null ? <p className="text-[14px] text-[#5C544B]">Свободных мест: {chosen.remainingSeats}</p> : null}
          </fieldset>
          <div className="space-y-2">
            <ContactFields phone={phone} onPhone={setPhone}
              name={{ required: true, maxLength: 150, value: name, onChange: (event) => setName(event.target.value) }} />
            <input type="email" autoComplete="email" placeholder="Email (необязательно)" aria-label="Email" className={FIELD} value={email} onChange={(event) => setEmail(event.target.value)} />
          </div>
          {chosen && (
            <div aria-live="polite" className="rounded-2xl bg-[#FFE8DC] p-4 text-sm">
              {quoteLoading ? "Пересчитываем стоимость…" :
                quoteError ? <span className="text-destructive">{quoteError}</span> :
                priceQuote?.status === "FIXED" && priceQuote.totalByn !== null
                  ? <div className="space-y-1">
                    <strong>Стоимость заявки: {priceQuote.totalByn} BYN</strong>
                    {priceQuote.extension && <p className="text-xs text-muted-foreground">
                      Продление {priceQuote.extension.hours} ч — {priceQuote.extension.amountByn} BYN
                      {priceQuote.extension.discountPercent > 0
                        ? ` (скидка ${priceQuote.extension.discountPercent}%)` : ""}
                    </p>}
                  </div>
                  : priceQuote ? <span>Стоимость уточняется у организатора</span>
                  : <span>Выберите тариф и время</span>}
              <p className="mt-1 text-xs text-muted-foreground">
                Сумма подтверждается сервером при отправке. Предварительная цена не резервирует место.
              </p>
            </div>
          )}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <button type="submit" className={PRIMARY} disabled={!isBookingPhone(phone) || !chosen || loading || submitting || optionsLoading || Boolean(optionsError) || quoteLoading || !priceQuote || Boolean(quoteError) || (groups.length > 0 && !selectedGroupId) || (shownTariffs.length > 0 && !selectedTariffId)}>
            {submitting ? "Отправляем…" : "Отправить заявку"}
          </button>
          {submitHint && <p className="text-center text-xs text-muted-foreground">{submitHint}</p>}
          <p className="text-xs text-muted-foreground">Заявка ещё не означает подтверждённую запись.</p>
        </form>
      )}
    </BookingWindow>
  );
}
