"use client";

import { businessRejectionReasons } from "@/lib/booking/businessBookingDecisionSchema";
import { Textarea } from "@/components/ui/textarea";
import { EventParticipantsDialog } from "@/components/business/events/EventParticipantsDialog";
import type { EventCalendarSummary } from "@/lib/business/eventCalendarSummary";

import { formatChildLabel, formatParticipantsLine } from "@/lib/booking/bookingParticipants";
import { Button } from "@/components/ui/button";
import { BookingChatButton, BookingChatComposer } from "@/components/business/bookings/BookingChatButton";
import { BookingRow } from "@/components/business/bookings/BookingRow";
import type { ReactNode } from "react";
import { renderCurrencyText } from "@/components/icons/BelarusianRubleIcon";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { BookingStatus } from "@prisma/client";
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon, PhoneIcon } from "@/components/icons/solar";
import { ResponsiveOverlay } from "@/components/ui/responsive-overlay";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { useNotificationStore } from "@/features/notifications/store";
import { formatPriceBr } from "@/lib/formatters/formatPriceBr";
import { normalizeUiCurrencyText } from "@/lib/formatters/format-price";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  CALENDAR_FILTERS, bookingDate, filterCalendarBookings, matchesCalendarFilter, parseCalendarFilter, type CalendarSort,
} from "@/lib/business/bookingCalendarFilter";
import { pluralize } from "@/lib/formatters/pluralize";
import type { BusinessBookingItem } from "@/server/services/booking/bookingQuery.service";

type BookingDecisionPreview = import("@/server/services/booking/bookingDecisionAvailability.service").BookingDecisionAvailability;

/** Столько заявок сервер отдаёт за один раз. */
const LIST_LIMIT = 200;
const WEEKDAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

const STATUS_LABEL: Record<BookingStatus, string> = {
  NEW: "Ждёт ответа",
  CONFIRMED: "Подтверждена",
  COMPLETED: "Завершена",
  REJECTED: "Отменена",
  CANCELLED: "Отменена",
  EXPIRED: "Истекла",
};

function toDateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function fromDateKey(value: string): Date {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, (month ?? 1) - 1, day ?? 1);
}

/** Дни месяца целыми неделями, начиная с понедельника. */
function monthDays(month: Date): Date[] {
  const offset = (new Date(month.getFullYear(), month.getMonth(), 1).getDay() + 6) % 7;
  const length = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  return Array.from({ length: Math.ceil((offset + length) / 7) * 7 }, (_, index) =>
    new Date(month.getFullYear(), month.getMonth(), index - offset + 1));
}

function formatAbsoluteDate(dateIso: string): string {
  const date = new Date(dateIso);
  return new Intl.DateTimeFormat("ru-RU", {
    day: "numeric",
    month: "long",
    year: "numeric",
    weekday: "short",
  }).format(date);
}

function formatTime(dateIso: string): string {
  return new Intl.DateTimeFormat("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(dateIso));
}

function isToday(dateIso: string): boolean {
  return toDateKey(new Date(dateIso)) === toDateKey(new Date());
}

function isYesterday(dateIso: string): boolean {
  const day = new Date();
  day.setDate(day.getDate() - 1);
  return toDateKey(new Date(dateIso)) === toDateKey(day);
}

function formatReceivedLabel(dateIso: string): string {
  if (isToday(dateIso)) return `Заявка получена сегодня в ${formatTime(dateIso)}`;
  if (isYesterday(dateIso)) return `Заявка получена вчера в ${formatTime(dateIso)}`;
  return `Заявка получена ${formatAbsoluteDate(dateIso)} в ${formatTime(dateIso)}`;
}

function getBookingPrimaryDateKey(booking: BusinessBookingItem): string | null {
  if (booking.session?.startsAt) return toDateKey(new Date(booking.session.startsAt));
  if (booking.requestedDate) return toDateKey(new Date(booking.requestedDate));
  if (booking.campShiftDateFrom) return toDateKey(new Date(booking.campShiftDateFrom));
  return null;
}

function formatShortSchedule(booking: BusinessBookingItem): string {
  if (booking.session?.startsAt) {
    return `${formatAbsoluteDate(booking.session.startsAt)} · ${formatTime(booking.session.startsAt)}`;
  }
  if (booking.requestedDate) {
    return `${formatAbsoluteDate(booking.requestedDate)}${
      booking.requestedTime ? ` · ${booking.requestedTime}` : ""
    }`;
  }
  if (booking.campShiftDateFrom) {
    return `${formatAbsoluteDate(booking.campShiftDateFrom)}${
      booking.campShiftDateTo ? ` — ${formatAbsoluteDate(booking.campShiftDateTo)}` : ""
    }`;
  }
  return "Дата уточняется";
}

function formatPriceLabel(booking: BusinessBookingItem): string | null {
  if (booking.offer?.priceFrom != null) {
    return formatPriceBr(booking.offer.priceFrom, { from: true });
  }
  if (booking.activity?.priceFrom != null) {
    return formatPriceBr(booking.activity.priceFrom, { from: true });
  }
  if (booking.offer?.priceText) return normalizeUiCurrencyText(booking.offer.priceText);
  if (booking.activity?.priceText) return normalizeUiCurrencyText(booking.activity.priceText);
  return null;
}

function getParticipantAgeNote(booking: BusinessBookingItem): string | null {
  if (booking.participantsOutsideAge.length === 0) return null;
  const who = booking.participantsOutsideAge.map(formatChildLabel).join(", ");
  return `Возраст вне диапазона события${booking.eventAgeLabel ? ` (${booking.eventAgeLabel})` : ""}: ${who}`;
}

function formatScheduleWithoutYear(booking: BusinessBookingItem): string {
  return formatShortSchedule(booking).replaceAll(` ${new Date().getFullYear()} г.`, "");
}

function getParticipantsValue(booking: BusinessBookingItem): string {
  return formatParticipantsLine({
    adultsCount: booking.adultsCount,
    childrenCount: booking.childrenCount,
    children: booking.participantChildren,
    legacyChild: { name: booking.childName, age: booking.childAge },
  }) || "Уточняется";
}

function formatPanelTime(booking: BusinessBookingItem): string {
  if (booking.session?.startsAt) return formatTime(booking.session.startsAt);
  if (booking.requestedTime) return booking.requestedTime.replace("-", "–");
  return "Время уточняется";
}

export function BookingsPageClient({ revision = 0 }: { revision?: number } = {}) {
  const searchParams = useSearchParams();
  const [today] = useState(() => new Date());
  const [selected, setSelected] = useState(() => {
    const date = searchParams.get("date");
    return date ? fromDateKey(date) : new Date();
  });
  const [items, setItems] = useState<BusinessBookingItem[] | null>(null);
  const [slots, setSlots] = useState<EventCalendarSummary[]>([]);
  const router = useRouter();
  const pathname = usePathname();
  const filter = parseCalendarFilter(searchParams.get("status"));
  const sort: CalendarSort = searchParams.get("sort") === "oldest" ? "oldest" : "newest";
  const [refresh, setRefresh] = useState(0);
  const [roster, setRoster] = useState<EventCalendarSummary | null>(null);
  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(null);
  const [detail, setDetail] = useState<BusinessBookingItem | null>(null);
  const [detailRefresh, setDetailRefresh] = useState(0);
  const refreshBusinessUnreadOnly = useNotificationStore((s) => s.refreshBusinessUnreadOnly);
  const month = `${selected.getFullYear()}-${selected.getMonth()}`;

  useEffect(() => {
    const idFromUrl = searchParams.get("id") ?? searchParams.get("request");
    if (idFromUrl) setSelectedBookingId(idFromUrl);
    const date = searchParams.get("date");
    if (date) setSelected(fromDateKey(date));
  }, [searchParams]);

  useEffect(() => {
    fetch("/api/business/bookings/check-stale", { method: "POST", credentials: "include" }).catch(() => {});
  }, []);

  const fetchBookings = useCallback(async () => {
    try {
      const res = await fetch("/api/business/bookings", { credentials: "include" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { items: BusinessBookingItem[] };
      setItems(data.items ?? []);
    } catch (err) {
      console.error("[BookingsPageClient] fetch error", err);
      setItems([]);
      toast.error("Не удалось загрузить заявки");
    }
  }, []);

  useEffect(() => { void fetchBookings(); }, [fetchBookings, revision, refresh]);

  // Участники событий считаются на сервере: общий список ограничен 200 строками.
  useEffect(() => {
    const controller = new AbortController();
    const [year, index] = month.split("-").map(Number);
    const from = toDateKey(new Date(year!, index!, 1));
    const to = toDateKey(new Date(year!, index! + 1, 1));
    void fetch("/api/business/bookings/calendar-summary?from=" + from + "&to=" + to, {
      credentials: "include", cache: "no-store", signal: controller.signal,
    })
      .then((res) => {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json() as Promise<{ slots: EventCalendarSummary[] }>;
      })
      .then((body) => { if (!controller.signal.aborted) setSlots(body.slots ?? []); })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        console.error("[BookingsPageClient] calendar event summary", error);
        setSlots([]);
      });
    return () => controller.abort();
  }, [month, revision, refresh]);

  // Контакты и имена — только у одной открытой заявки: её отдаёт отдельный запрос с аудитом.
  useEffect(() => {
    setDetail(null);
    if (!selectedBookingId) return;
    const controller = new AbortController();
    void fetch(`/api/business/bookings/${encodeURIComponent(selectedBookingId)}`, {
      credentials: "include", cache: "no-store", signal: controller.signal,
    }).then(async (response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json() as Promise<BusinessBookingItem>;
    }).then((item) => {
      if (!controller.signal.aborted) setDetail(item);
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      console.error("[BookingsPageClient] booking detail", error);
      toast.error("Не удалось открыть подробности заявки");
    });
    return () => controller.abort();
  }, [selectedBookingId, detailRefresh]);

  const handleStatusChange = useCallback(
    async (id: string, status: BookingStatus, reason?: string, comment?: string) => {
      try {
        const res = await fetch(`/api/business/bookings/${id}/status`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ status, ...(reason ? { reason, comment } : {}) }),
        });
        if (!res.ok) {
          const err = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(err.error ?? `HTTP ${res.status}`);
        }
        toast.success("Статус обновлён");
        setDetailRefresh((value) => value + 1);
        setRefresh((value) => value + 1);
        void refreshBusinessUnreadOnly({ force: true });
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Ошибка обновления");
        throw err;
      }
    },
    [refreshBusinessUnreadOnly],
  );

  // Записи на сеанс события собираются в одну строку с участниками; остальные — поимённо.
  const sessionSlots = useMemo(() => slots.filter((slot) => slot.sessionId), [slots]);
  const single = useMemo(() => (items ?? []).filter((item) =>
    item.status === BookingStatus.COMPLETED ||
    ((item.status === BookingStatus.NEW || item.status === BookingStatus.CONFIRMED) &&
      (item.publicationType !== "EVENT" || !item.session))), [items]);

  const days = useMemo(() => {
    const result = new Map<string, { people: number; waiting: boolean }>();
    const add = (key: string, people: number, waiting: boolean) => {
      const day = result.get(key) ?? { people: 0, waiting: false };
      result.set(key, { people: day.people + people, waiting: day.waiting || waiting });
    };
    for (const slot of sessionSlots) add(slot.date, slot.adults + slot.children, slot.newCount > 0);
    for (const item of single) {
      const key = getBookingPrimaryDateKey(item);
      if (key) add(key, (item.adultsCount ?? 0) + (item.childrenCount ?? 0), item.status === BookingStatus.NEW);
    }
    return result;
  }, [sessionSlots, single]);

  const key = toDateKey(selected);
  const daySlots = sessionSlots.filter((slot) => slot.date === key);
  const dayBookings = single
    .filter((item) => getBookingPrimaryDateKey(item) === key)
    .sort((a, b) => formatPanelTime(a).localeCompare(formatPanelTime(b)));

  const listed = useMemo(() => (filter === "day" ? [] : filterCalendarBookings(items ?? [], filter, sort)), [items, filter, sort]);
  // Отбор и порядок живут в адресе: ссылку можно открыть заново.
  const show = (next: { status?: string; sort?: string }) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("view", "calendar");
    for (const name of ["id", "request"]) params.delete(name);
    for (const [name, value] of Object.entries(next)) params.set(name, value);
    if (params.get("status") === "day") params.delete("status");
    router.replace(`${pathname}?${params}`, { scroll: false });
  };
  const openDay = (date: Date) => {
    setSelected(date);
    if (filter !== "day") show({ status: "day" });
  };

  const openMonth = (step: number) => {
    const first = new Date(selected.getFullYear(), selected.getMonth() + step, 1);
    const current = first.getFullYear() === today.getFullYear() && first.getMonth() === today.getMonth();
    setSelected(current ? today : first);
  };
  const monthTitle = selected.toLocaleDateString("ru-RU", { month: "long", year: "numeric" }).replace(" г.", "");
  const dayTitle = selected.toLocaleDateString("ru-RU", { weekday: "long", day: "numeric", month: "long" });
  const arrow = "flex h-11 w-11 items-center justify-center rounded-full bg-[#F6F1E9] text-[#141210] outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1]";
  const booking = detail?.id === selectedBookingId ? detail : null;

  return (
    <div className="space-y-5">
      <section aria-label="Календарь записей" className="mx-auto max-w-md">
        <div className="flex items-center gap-2">
          <h2 className="min-w-0 flex-1 text-[19px] font-semibold capitalize text-[#141210]">{monthTitle}</h2>
          {key !== toDateKey(today) ? (
            <button type="button" onClick={() => setSelected(today)}
              className="h-11 rounded-full px-3 text-[15px] font-semibold text-[#0369A1] outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1]">
              Сегодня
            </button>
          ) : null}
          <button type="button" onClick={() => openMonth(-1)} aria-label="Предыдущий месяц" className={arrow}>
            <ChevronLeftIcon className="h-5 w-5" />
          </button>
          <button type="button" onClick={() => openMonth(1)} aria-label="Следующий месяц" className={arrow}>
            <ChevronRightIcon className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-3 grid grid-cols-7 text-center text-[12px] text-[#6F675F]" aria-hidden>
          {WEEKDAYS.map((day) => <span key={day}>{day}</span>)}
        </div>
        <div className="mt-1 grid grid-cols-7 gap-y-1" role="group" aria-label="Выбор дня месяца">
          {monthDays(selected).map((date) => {
            const dateKey = toDateKey(date);
            if (date.getMonth() !== selected.getMonth()) return <span key={dateKey} />;
            const info = days.get(dateKey);
            const active = dateKey === key;
            return (
              <button key={dateKey} type="button" onClick={() => openDay(date)} aria-pressed={active}
                aria-label={`${date.getDate()}${info ? `, участников: ${info.people}` : ""}${info?.waiting ? ", есть новые" : ""}`}
                className="flex h-12 flex-col items-center rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1]">
                <span className={cn(
                  "flex h-8 w-8 items-center justify-center rounded-full text-[15px] font-semibold",
                  active ? "bg-[#0369A1] text-white" : dateKey === toDateKey(today) ? "text-[#0369A1]" : "text-[#141210]",
                )}>
                  {date.getDate()}
                </span>
                {info ? (
                  <span className={cn("text-[11px] font-semibold leading-none", info.waiting ? "text-[#C2410C]" : "text-[#6F675F]")}>
                    {info.people || "•"}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </section>

      <div role="group" aria-label="Какие заявки показать" className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
        {CALENDAR_FILTERS.map(({ value, label }) => {
          const active = value === filter;
          const count = value === "day" ? 0 : (items ?? []).filter((item) => matchesCalendarFilter(item, value)).length;
          return (
            <button key={value} type="button" aria-pressed={active} onClick={() => show({ status: value })}
              className={cn("inline-flex h-11 shrink-0 items-center gap-2 rounded-full px-4 text-[15px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1]",
                active ? "bg-[#0369A1] text-white" : "bg-[#F6F1E9] text-[#141210]")}>
              {label}
              {count ? <span className="text-[13px] opacity-60">{count}</span> : null}
            </button>
          );
        })}
      </div>

      {filter !== "day" ? (
        <section aria-label="Заявки за все даты">
          <Select value={sort} onValueChange={(value) => show({ sort: value })}>
            <SelectTrigger aria-label="Порядок" className="min-h-11 w-full rounded-full border-0 bg-[#F6F1E9] px-4 text-[15px] font-semibold text-[#141210] sm:w-auto sm:min-w-[160px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="newest">Сначала новые</SelectItem>
              <SelectItem value="oldest">Сначала старые</SelectItem>
            </SelectContent>
          </Select>
          {items === null ? (
            <div className="mt-3 h-16 animate-pulse rounded-2xl bg-[#F6F1E9]" aria-hidden />
          ) : listed.length === 0 ? (
            <p className="py-8 text-center text-[15px] text-[#6F675F]">Таких заявок нет</p>
          ) : (
            <ul className="divide-y divide-[#ECE6DD]">
              {listed.map((item) => {
                const date = bookingDate(item);
                return (
                  <li key={item.id}>
                    <BookingRow
                      tile={date
                        ? { main: new Date(date).getDate(), sub: new Date(date).toLocaleDateString("ru-RU", { month: "short" }).replace(".", "") }
                        : { main: "—" }}
                      title={item.display.title}
                      details={getParticipantsValue(item)}
                      tone={item.status === BookingStatus.NEW ? "alert" : item.status === BookingStatus.CONFIRMED ? "success" : "muted"}
                      hint={date ? STATUS_LABEL[item.status] : `${STATUS_LABEL[item.status]} · дата не выбрана`}
                      onOpen={() => setSelectedBookingId(item.id)}
                    />
                  </li>
                );
              })}
            </ul>
          )}
          {items && items.length >= LIST_LIMIT ? <p className="text-center text-[13px] text-[#6F675F]">Заявок много: показана часть, до {LIST_LIMIT}.</p> : null}
        </section>
      ) : (
      <section aria-label="Записи выбранного дня" className="border-t border-[#ECE6DD] pt-4">
        <h2 className="text-[19px] font-semibold text-[#141210] first-letter:uppercase">{dayTitle}</h2>
        {items === null ? (
          <div className="mt-3 h-16 animate-pulse rounded-2xl bg-[#F6F1E9]" aria-hidden />
        ) : daySlots.length + dayBookings.length === 0 ? (
          <p className="py-8 text-center text-[15px] text-[#6F675F]">Записей нет</p>
        ) : (
          <ul className="divide-y divide-[#ECE6DD]">
            {daySlots.map((slot) => (
              <li key={slot.activityId + slot.time}>
                <BookingRow
                  tile={{ main: slot.time || "—" }}
                  title={slot.title}
                  details={`${pluralize(slot.bookings, ["запись", "записи", "записей"])} · ${slot.adults + slot.children} чел.`}
                  tone={slot.newCount ? "alert" : "success"}
                  hint={slot.newCount ? `Ждут ответа: ${slot.newCount}` : "Подтверждено"}
                  onOpen={() => setRoster(slot)}
                />
              </li>
            ))}
            {dayBookings.map((item) => (
              <li key={item.id}>
                <BookingRow
                  tile={{ main: item.session?.startsAt || item.requestedTime ? formatPanelTime(item).slice(0, 5) : "—" }}
                  title={item.display.title}
                  details={getParticipantsValue(item)}
                  tone={item.status === BookingStatus.NEW ? "alert" : item.status === BookingStatus.CONFIRMED ? "success" : "muted"}
                  hint={STATUS_LABEL[item.status]}
                  onOpen={() => setSelectedBookingId(item.id)}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
      )}

      {roster ? (
        <EventParticipantsDialog open onOpenChange={() => setRoster(null)} onChanged={() => setRefresh((value) => value + 1)}
          activityId={roster.activityId} title={roster.title} sessionId={roster.sessionId} date={roster.date} />
      ) : null}

      <BookingDetailsDrawer
        open={booking != null}
        booking={booking}
        onOpenChange={(open) => { if (!open) setSelectedBookingId(null); }}
        onStatusChange={handleStatusChange}
      />
    </div>
  );
}

export function BookingDetailsDrawer({
  open,
  booking,
  onOpenChange,
  onStatusChange,
  embedded = false,
}: {
  /** Только содержимое заявки: окно, шапку и «назад» даёт родитель. */
  embedded?: boolean;
  open: boolean;
  booking: BusinessBookingItem | null;
  onOpenChange: (open: boolean) => void;
  onStatusChange: (id: string, status: BookingStatus, reason?: string, comment?: string) => Promise<void>;
}) {
  const [updating, setUpdating] = useState<BookingStatus | null>(null);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectionReason, setRejectionReason] = useState("");
  const [rejectionComment, setRejectionComment] = useState("");
  const [decision, setDecision] = useState<BookingDecisionPreview | null>(null);
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [reoffer, setReoffer] = useState<{ eligible: boolean; reason: string | null; invitation: { status: string; expiresAt: string } | null } | null>(null);
  const [sendingReoffer, setSendingReoffer] = useState(false);
  const reofferBookingRef = useRef(booking?.id);
  useEffect(() => {
    reofferBookingRef.current = booking?.id;
    setSendingReoffer(false);
  }, [booking?.id]);
  const [decisionRevision, setDecisionRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setDecision(null);
    setDecisionError(null);
    if (!open || !booking?.id || booking.status !== BookingStatus.NEW) {
      return () => controller.abort();
    }
    // A Telegram Mini App link opens this same authorized booking detail.
    void fetch("/api/business/bookings/" + encodeURIComponent(booking.id) + "/decision", {
      cache: "no-store", credentials: "include", signal: controller.signal,
    }).then(async (res) => {
      if (!res.ok) throw new Error("Не удалось проверить места");
      return res.json() as Promise<BookingDecisionPreview>;
    }).then((result) => {
      if (!controller.signal.aborted) setDecision(result);
    }).catch(() => {
      if (!controller.signal.aborted) setDecisionError("Не удалось проверить места. Обновите заявку.");
    });
    return () => controller.abort();
  }, [open, booking?.id, booking?.status, booking?.publicationType, decisionRevision]);

  useEffect(() => {
    setRejectOpen(false);
    setRejectionReason("");
    setRejectionComment("");
  }, [booking?.id]);

  useEffect(() => {
    const controller = new AbortController();
    setReoffer(null);
    if (!open || !booking?.id || booking.status !== BookingStatus.REJECTED ||
        booking.publicationType !== "EVENT" || !booking.hasCustomerAccount) return () => controller.abort();
    void fetch(`/api/business/bookings/${encodeURIComponent(booking.id)}/reoffer`, {
      credentials: "include", cache: "no-store", signal: controller.signal,
    }).then((response) => {
      if (!response.ok) throw new Error("Не удалось проверить повторное предложение");
      return response.json() as Promise<{ eligible: boolean; reason: string | null; invitation: { status: string; expiresAt: string } | null }>;
    }).then((next) => { if (!controller.signal.aborted) setReoffer(next); })
      .catch(() => { if (!controller.signal.aborted) setReoffer({ eligible: false, reason: "Проверка недоступна", invitation: null }); });
    return () => controller.abort();
  }, [open, booking?.id, booking?.status, booking?.publicationType, booking?.hasCustomerAccount]);
  const [chat, setChat] = useState<{ bookingId: string; open: boolean }>({ bookingId: "", open: false });
  const isDesktop = useMediaQuery("(min-width: 768px)");

  if (!booking) return null;
  const canChat =
    booking.hasCustomerAccount && !booking.directThreadId && booking.directAvailable !== false;
  const chatOpen = canChat && chat.open && chat.bookingId === booking.id;

  const needsTime = booking.status === BookingStatus.NEW && !booking.session?.startsAt && !booking.requestedTime;
  const ageNote = getParticipantAgeNote(booking);
  const price = formatPriceLabel(booking);
  const isNew = booking.status === BookingStatus.NEW;
  const isConfirmed = booking.status === BookingStatus.CONFIRMED;
  const canConfirm = isNew && decision?.canConfirm === true;
  const canReject = isNew || isConfirmed;

  const handleAction = async (status: BookingStatus) => {
    setUpdating(status);
    try {
      await onStatusChange(booking.id, status,
        status === BookingStatus.REJECTED || status === BookingStatus.CANCELLED ? rejectionReason : undefined, rejectionComment);
      if (status === BookingStatus.REJECTED || status === BookingStatus.CANCELLED) {
        setRejectOpen(false);
        setRejectionReason("");
        setRejectionComment("");
      }
    } catch {
      setDecisionRevision((revision) => revision + 1);
      // The caller displays the API error. Keep the rejection reason for retry.
    } finally {
      setUpdating(null);
    }
  };

  const sendReoffer = async () => {
    if (!booking || sendingReoffer) return;
    const requestedBookingId = booking.id;
    setSendingReoffer(true);
    try {
      const response = await fetch(`/api/business/bookings/${encodeURIComponent(booking.id)}/reoffer`, {
        method: "POST", credentials: "include",
      });
      const next = (await response.json()) as { error?: string; status?: string; expiresAt?: string };
      if (reofferBookingRef.current !== requestedBookingId) return;
      if (!response.ok) throw new Error(next.error ?? "Не удалось отправить предложение");
      setReoffer({ eligible: false, reason: null, invitation: { status: next.status ?? "OFFERED", expiresAt: next.expiresAt ?? "" } });
      toast.success("Предложение создано. Клиент сможет ответить в mamaGo.");
    } catch (cause) {
      if (reofferBookingRef.current === requestedBookingId) toast.error(cause instanceof Error ? cause.message : "Ошибка соединения");
    } finally {
      if (reofferBookingRef.current === requestedBookingId) setSendingReoffer(false);
    }
  };

  const orderRows: { label: string; value: ReactNode }[] = [
    { label: "Когда", value: formatScheduleWithoutYear(booking) },
    ...(booking.campShiftTitle ? [{ label: "Смена", value: booking.campShiftTitle }] : []),
    { label: "Участники", value: getParticipantsValue(booking) },
    ...(ageNote ? [{ label: "Возраст", value: ageNote }] : []),
    ...(booking.display.meta ? [{ label: "Особенности", value: booking.display.meta }] : []),
    { label: "Стоимость", value: price ? renderCurrencyText(price, { iconSize: "text" }) : "—" },
  ];


  // Одна строка о местах: занятые и запрошенные выводятся из неё же.
  const seatsLine = !decision ? (decisionError ?? "Проверяем свободные места…")
    : decision.code !== "AVAILABLE" || decision.remaining === 0 ? decision.message
    : decision.adultsRemaining != null || decision.childrenRemaining != null
      ? `Свободно: взрослых мест ${decision.adultsRemaining ?? 0} · детских ${decision.childrenRemaining ?? 0}`
      : decision.remaining != null ? `Свободно мест: ${decision.remaining}${decision.capacity != null ? ` из ${decision.capacity}` : ""}` : decision.message;

  const panel = (
        <div className="flex min-h-0 flex-1 overflow-hidden">
          <div
            className={cn(
              "flex min-h-0 w-[200%] shrink-0 transition-transform duration-300 ease-out motion-reduce:transition-none",
              chatOpen && "-translate-x-1/2",
            )}
          >
          <div
            className="flex w-1/2 shrink-0 flex-col"
            inert={chatOpen}
            aria-hidden={chatOpen}
          >
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-4 sm:px-6 sm:pt-6">
          <div className="flex items-start justify-between gap-3 px-1">
            <div className="min-w-0">
              <p className={cn(
                "text-[17px] font-semibold",
                isNew ? "text-[#C2410C]" : isConfirmed ? "text-[#1E7A46]"
                  : booking.status === BookingStatus.REJECTED || booking.status === BookingStatus.CANCELLED ? "text-[#9B1C31]" : "text-[#6F675F]",
              )}>
                {needsTime ? "Нужно выбрать время" : STATUS_LABEL[booking.status]}
              </p>
              <p className="mt-0.5 text-[13px] text-[#6F675F]">
                № {booking.requestNumber} · {formatReceivedLabel(booking.createdAt).replace("Заявка получена", "получена")}
              </p>
            </div>
            <div className={cn("flex shrink-0 items-center gap-1", embedded && "hidden")}>
              <button type="button" onClick={() => onOpenChange(false)} aria-label="Закрыть детали"
                className="flex h-11 w-11 items-center justify-center rounded-full bg-[#F6F1E9] text-[#141210]">
                <CloseIcon className="h-5 w-5" />
              </button>
            </div>
          </div>

          <section className="mt-4 rounded-[24px] bg-white px-5 py-4">
            <h3 className="text-[19px] font-semibold leading-snug text-[#141210]">{booking.display.title}</h3>
            <p className="mt-0.5 text-[13px] text-[#6F675F]">{booking.display.typeLabel}</p>
            <dl className="mt-3 divide-y divide-[#ECE6DD]">
              {orderRows.map((row) => (
                <div key={row.label} className="flex items-baseline justify-between gap-4 py-3 last:pb-0">
                  <dt className="shrink-0 text-[15px] text-[#6F675F]">{row.label}</dt>
                  <dd className="min-w-0 text-right text-[15px] font-semibold text-[#141210]">{row.value}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="mt-3 rounded-[24px] bg-white px-5 py-4">
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <div className="truncate text-[17px] font-semibold text-[#141210]">{booking.customerName}</div>
                <div className="mt-0.5 text-[15px] text-[#6F675F]">
                  {booking.customerPhone || "Контакт скрыт"}{booking.source === "MANUAL" ? " · добавлено вручную" : ""}
                </div>
              </div>
              {booking.customerPhone ? (
                <a href={`tel:${booking.customerPhone}`} aria-label="Позвонить по действующей заявке"
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#F6F1E9] text-[#141210]">
                  <PhoneIcon className="h-5 w-5" />
                </a>
              ) : null}
              {booking.hasCustomerAccount ? (
                <BookingChatButton booking={booking} iconOnly onCompose={() => setChat({ bookingId: booking.id, open: true })} />
              ) : null}
            </div>
            {booking.customerComment ? (
              <p className="mt-3 whitespace-pre-wrap border-t border-[#ECE6DD] pt-3 text-[15px] leading-6 text-[#3A342E]">{booking.customerComment}</p>
            ) : null}
          </section>

          {(booking.status === BookingStatus.REJECTED || booking.status === BookingStatus.CANCELLED) && booking.rejectionReason ? (
            <section className="mt-3 rounded-[24px] bg-white px-5 py-4">
              <p className="text-[13px] text-[#6F675F]">Причина отказа</p>
              <p className="mt-1 whitespace-pre-wrap text-[15px] text-[#141210]">{booking.rejectionReason}</p>
            </section>
          ) : null}
        </div>

        <div className="shrink-0 px-4 pb-[max(env(safe-area-inset-bottom),16px)] pt-2 empty:hidden sm:px-6">
          {isNew ? (
            <p role="status" className={cn("mb-3 text-center text-[13px]", decision && !decision.canConfirm || decisionError ? "text-[#9B1C31]" : "text-[#6F675F]")}>
              {seatsLine}
              {decision?.resourceLimits?.map((resource) => (
                <span key={resource.id} className="mt-1 block">
                  {resource.name}
                  {resource.capacity === null ? " · без ограничения" : resource.capacity !== undefined ? ` · вместимость ${resource.capacity}` : ""}
                  {` · запрошено ${resource.requested} · ${resource.available ? "доступен" : "недоступен"}`}
                </span>
              ))}
            </p>
          ) : null}
          {booking.status === BookingStatus.REJECTED && booking.publicationType === "EVENT" && booking.hasCustomerAccount ? (
            <div className="mb-3 space-y-2 rounded-[24px] bg-white p-4 text-sm">
              {reoffer?.invitation ? (
                <p>Повторное предложение: {reoffer.invitation.status === "OFFERED" ? "ожидает ответа клиента" : reoffer.invitation.status}</p>
              ) : reoffer?.eligible ? (
                <Button type="button" variant="business" disabled={sendingReoffer} onClick={() => void sendReoffer()}
                  className="min-h-11 w-full">
                  {sendingReoffer ? "Отправляем…" : "Предложить освободившееся место"}
                </Button>
              ) : <p>{reoffer?.reason ?? "Проверяем возможность повторной записи…"}</p>}
            </div>
          ) : null}
          {rejectOpen && canReject ? (
            <div className="space-y-3">
              <label htmlFor="business-booking-rejection-reason" className="block text-sm font-semibold text-[#141210]">
                Причина отказа — обязательна
              </label>
              <select id="business-booking-rejection-reason" value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                className="h-12 w-full rounded-2xl border border-[#ECE6DD] bg-white px-3 text-base">
                <option value="">Выберите причину</option>
                {businessRejectionReasons.map((reason) => <option key={reason} value={reason}>{reason}</option>)}
              </select>
              <label htmlFor="business-booking-rejection-comment" className="block text-sm">
                Пояснение{rejectionReason === "Другая причина" ? " — обязательно" : " (необязательно)"}
              </label>
              <Textarea id="business-booking-rejection-comment" maxLength={500} rows={3}
                value={rejectionComment} required={rejectionReason === "Другая причина"}
                onChange={(e) => setRejectionComment(e.target.value)} />
              <div className="flex gap-2">
                <button type="button" disabled={updating !== null}
                  className="h-12 flex-1 rounded-full bg-[#F6F1E9] px-4 text-[15px] font-semibold text-[#141210]"
                  onClick={() => setRejectOpen(false)}>Назад</button>
                <button type="button"
                  disabled={updating !== null || !rejectionReason || (rejectionReason === "Другая причина" && !rejectionComment.trim())}
                  className="h-12 flex-1 rounded-full bg-[#9B1C31] px-4 text-[15px] font-semibold text-white disabled:opacity-50"
                  onClick={() => void handleAction(isConfirmed ? BookingStatus.CANCELLED : BookingStatus.REJECTED)}>
                  {updating ? "Сохраняем…" : isConfirmed ? "Отменить запись" : "Отклонить заявку"}
                </button>
              </div>
            </div>
          ) : isNew ? (
            <div className="flex flex-col gap-1 md:flex-row-reverse md:items-center md:gap-4">
              <button
                type="button"
                onClick={() => void handleAction(BookingStatus.CONFIRMED)}
                disabled={updating !== null || !canConfirm}
                className="inline-flex h-14 w-full items-center justify-center rounded-full bg-[#0369A1] px-6 text-base font-semibold text-white transition hover:bg-[#075985] disabled:cursor-wait disabled:opacity-70 md:flex-1"
              >
                {updating === BookingStatus.CONFIRMED ? "Сохраняем..." : "Подтвердить заявку"}
              </button>
              <button
                type="button"
                onClick={() => setRejectOpen(true)}
                disabled={updating !== null}
                className="inline-flex h-12 w-full items-center justify-center rounded-full px-6 text-base font-semibold text-[#9B1C31] disabled:cursor-wait disabled:opacity-70 md:w-auto"
              >
                {updating ? "Сохраняем..." : isConfirmed ? "Отменить запись" : "Отклонить"}
              </button>
            </div>
          ) : canReject ? (
            // Итог визита отмечается в «Записях» и только после даты.
            <button
              type="button"
              onClick={() => setRejectOpen(true)}
              disabled={updating !== null}
              className="inline-flex h-12 w-full items-center justify-center rounded-full px-6 text-[15px] font-semibold text-[#9B1C31] disabled:cursor-wait disabled:opacity-70"
            >
              {updating ? "Сохраняем..." : "Отменить запись"}
            </button>
          ) : null}
        </div>
          </div>
          <div
            className="flex w-1/2 shrink-0 flex-col"
            inert={!chatOpen}
            aria-hidden={!chatOpen}
          >
            {canChat ? (
              <BookingChatComposer
                key={booking.id}
                booking={booking}
                subtitle={booking.display.title}
                active={chatOpen}
                onBack={() => setChat({ bookingId: booking.id, open: false })}
                onClose={() => onOpenChange(false)}
              />
            ) : null}
          </div>
          </div>
        </div>
  );
  if (embedded) return panel;

  // Телефон — общее окно снизу, как все модалки; компьютер — панель справа рядом со списком.
  return (
    <ResponsiveOverlay
      open={open}
      onOpenChange={(next) => {
        // Сначала закрывается чат, потом сама заявка.
        if (!next && chatOpen) setChat({ bookingId: booking.id, open: false });
        else onOpenChange(next);
      }}
      a11yTitle="Детали заявки"
      variant="chromeless"
      placement={isDesktop ? "right" : "responsive"}
      heightMode="tall"
      bodyClassName="flex flex-col overflow-hidden"
      sheetContentClassName={cn(
        "bg-[#FBF8F4]",
        isDesktop && "inset-y-3 right-3 !h-auto w-[calc(100%-1.5rem)] !max-w-[580px] rounded-[28px] border-0 shadow-[0_24px_70px_rgba(15,23,42,0.18)]",
      )}
    >
      {panel}
    </ResponsiveOverlay>
  );
}
