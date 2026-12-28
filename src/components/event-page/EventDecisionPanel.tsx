"use client";

import { ReputationLine } from "@/components/reputation/ReputationLine";
import { DISCUSSIONS_COUNT } from "@/features/discussions/count";
import "@/styles/event-page.css";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ClockIcon, PhoneIcon } from "@/components/icons/solar";
import { cn } from "@/lib/utils";
import { formatCompactPrice } from "@/components/shared/PublicationPriceDisplay";
import { renderCurrencyText } from "@/components/icons/BelarusianRubleIcon";
import { pluralRu } from "@/lib/event/pluralRu";
import type { EventPageData, EventPageSession } from "@/lib/event/eventPageTypes";
import { DEFAULT_TZ } from "@/server/geo/geoConstants";
import type { OwnEventBooking } from "@/lib/event/ownEventBooking";
import { OwnerEditDropdown } from "./OwnerEditDropdown";
import { EventSimpleBookingModal } from "./EventSimpleBookingModal";
import { CallActionButton } from "@/components/shared/CallActionButton";
import { postAnalyticsEvent } from "@/lib/analytics/client";

type EventDecisionPanelProps = {
  data: Pick<
    EventPageData,
    | "id"
    | "citySlug"
    | "categoryLabel"
    | "title"
    | "priceLabel"
    | "venue"
    | "media"
    | "cta"
    | "ownerEditHref"
    | "durationMinutes"
  >;
  isAuthenticated?: boolean;
  onBooked?: (bookingId: string) => void;
  initialSessionId?: string | null;
  sessions: EventPageSession[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  getSessionBooking?: (sessionId: string) => OwnEventBooking | null;
  /** Why it suits this family; only built from real child ages. */
  fitLine?: string;
  sessionLine?: string;
  /** ISO date-time of next session — used for countdown. */
  sessionTargetDate?: string;
  onBuy: () => void;
  /** Own active booking (private, client-fetched): replaces the «Записаться» button. */
  bookedState?: { text: string; shortText: string; href: string } | null;
  /** Book another slot while a booking already exists. */
  onBookOther?: () => void;
};

/** Countdown hook — returns d/h/m/s refreshed every second. */
function useCountdown(targetIso?: string) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const startId = window.setTimeout(tick, 0);
    const intervalId = window.setInterval(tick, 1000);
    return () => {
      window.clearTimeout(startId);
      window.clearInterval(intervalId);
    };
  }, []);
  if (!targetIso || now === null) return null;
  const ms = Math.max(0, new Date(targetIso).getTime() - now);
  return {
    d: Math.floor(ms / 86_400_000),
    h: Math.floor((ms % 86_400_000) / 3_600_000),
    m: Math.floor((ms % 3_600_000) / 60_000),
    s: Math.floor((ms % 60_000) / 1_000),
    done: ms === 0,
  };
}

export function EventHeading({ data }: { data: Pick<EventPageData, "categoryLabel" | "ageFromBadge" | "title"> & Partial<Pick<EventPageData, "factChips">> }) {
  const chip = "inline-flex h-[30px] items-center rounded-full px-3 text-[14px] font-semibold";
  return (
    <div className="min-w-0 [overflow-wrap:anywhere]">
      <div className="flex flex-wrap items-center gap-2">
        {data.categoryLabel && <span className={cn(chip, "bg-[#FFE8DC] text-[#A84A22]")}>{data.categoryLabel}</span>}
        {data.ageFromBadge && <span className={cn(chip, "bg-[#F6F1E9] text-[#141210]")}>{data.ageFromBadge}</span>}
        {/* Формат, если событие не обычное офлайн. */}
        {data.factChips?.[0] && <span className={cn(chip, "bg-[#F6F1E9] text-[#141210]")}>{data.factChips[0].label}</span>}
      </div>
      <h1 className="mt-3 font-sans text-[29px] font-semibold leading-[1.15] tracking-[-0.03em] text-[#141210]">{data.title}</h1>
      <ReputationLine discussionsCount={DISCUSSIONS_COUNT} className="mt-2" />
    </div>
  );
}

function formatChipDay(iso: string): string {
  return new Date(iso)
    .toLocaleDateString("ru-RU", { weekday: "short", day: "numeric", month: "short", timeZone: DEFAULT_TZ })
    .replace(/\./g, "")
    .replace(/^./, (c) => c.toUpperCase());
}

function formatChipTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit", timeZone: DEFAULT_TZ });
}

/** «Сб, 26 дек, 12:30» — the chosen session under the price. */
export function formatSessionShort(iso: string): string {
  return `${formatChipDay(iso)}, ${formatChipTime(iso)}`;
}

const COUNTDOWN_UNITS = [
  ["d", ["день", "дня", "дней"]],
  ["h", ["час", "часа", "часов"]],
  ["m", ["минута", "минуты", "минут"]],
  ["s", ["секунда", "секунды", "секунд"]],
] as const;

export function EventDecisionPanel({
  data,
  isAuthenticated = false,
  onBooked,
  initialSessionId,
  sessions,
  selectedId,
  onSelect,
  getSessionBooking,
  fitLine,
  sessionLine,
  sessionTargetDate,
  onBuy,
  bookedState,
  onBookOther,
}: EventDecisionPanelProps) {
  const cd = useCountdown(sessionTargetDate);
  const [bookingOpen, setBookingOpen] = useState(false);

  return (
    <div className="flex flex-col">
      {fitLine && (
        <blockquote className="relative mt-6 rounded-3xl border border-primary px-5 pb-4 pt-[18px] font-pt-serif text-[17px] italic leading-[1.45] text-primary">
          <span aria-hidden className="absolute -top-3.5 left-4 h-7 bg-white px-2 text-[44px] leading-[44px]">“</span>
          {fitLine}
        </blockquote>
      )}

      <h2 className="mb-3 mt-[22px] text-[21px] font-semibold tracking-[-0.015em] text-[#141210]">Когда</h2>
      {sessions.length === 0 ? (
        <p className="text-[15px] text-[#5C544B]">Расписание уточняется. Сохраните событие, чтобы не потерять.</p>
      ) : (
        <div className="flex gap-2.5 overflow-x-auto [scrollbar-width:none]" role="group" aria-label="Выберите сеанс">
          {sessions.map((session) => {
            const closed = Boolean(session.purchaseClosed);
            const selected = !closed && session.id === selectedId;
            const booked = getSessionBooking?.(session.id) ?? null;
            // One small line under the time, so every chip keeps the same height.
            const note = booked
              ? { text: booked.status === "CONFIRMED" ? "Вы записаны" : "Ждём подтверждения", className: "font-semibold" }
              : closed
                ? { text: "sold out", className: "font-semibold text-red-600" }
                : session.title
                  ? { text: session.title, className: "" }
                  : null;
            return (
              <button
                key={session.id}
                type="button"
                disabled={closed}
                aria-pressed={selected}
                onClick={() => onSelect(session.id)}
                className={cn(
                  "flex h-[72px] min-w-[116px] shrink-0 flex-col justify-center rounded-[20px] px-[18px] text-left transition-colors",
                  selected ? "bg-primary text-white" : "bg-[#F6F1E9] text-[#141210]",
                  closed ? "cursor-not-allowed" : !selected && "hover:bg-[#ECE6DD]",
                )}
              >
                <span className={cn("text-[15px] leading-[19px]", closed && "text-[#141210]/45")}>{formatChipDay(session.startsAt)}</span>
                <span className={cn("text-[19px] font-semibold leading-[23px]", closed && "text-[#141210]/45")}>{formatChipTime(session.startsAt)}</span>
                {note && <span className={cn("max-w-[160px] truncate text-[11px] leading-[13px]", note.className)}>{note.text}</span>}
              </button>
            );
          })}
        </div>
      )}
      {data.durationMinutes && (
        <p className="mt-3 flex items-center gap-2 text-[15px] leading-snug text-[#5C544B]">
          <ClockIcon className="h-[18px] w-[18px]" aria-hidden />
          Продолжительность: {data.durationMinutes} {pluralRu(data.durationMinutes, ["минута", "минуты", "минут"])}
        </p>
      )}

      {/* Countdown — renders only after client mount to avoid hydration mismatch */}
      {cd && !cd.done && sessionTargetDate && (
        <div role="timer" aria-label="До ближайшего сеанса" className="mt-4 rounded-3xl bg-[#FFE8DC] p-4">
          <div className="flex items-center gap-2.5 text-[#A84A22]">
            <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-primary motion-safe:animate-pulse" />
            <span className="flex-1 text-[15px] font-semibold">До ближайшего сеанса</span>
            <span className="text-[14px]">{formatSessionShort(sessionTargetDate)}</span>
          </div>
          <div aria-hidden className="mt-3 grid grid-cols-4 gap-2">
            {COUNTDOWN_UNITS.map(([key, forms]) => (
              <div key={key} className="flex flex-col items-center gap-0.5 rounded-2xl bg-white pb-2 pt-2.5">
                <span className={cn("text-[28px] font-semibold leading-[34px] tracking-[-0.02em] tabular-nums", key === "s" ? "text-primary" : "text-[#141210]")}>
                  {String(cd[key]).padStart(2, "0")}
                </span>
                <span className="text-[12.5px] text-[#5C544B]">{pluralRu(cd[key], forms)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Desktop price and main action; on phones they live in the bottom bar. */}
      <div className="mt-[18px] hidden flex-wrap items-center gap-x-5 gap-y-3 border-t border-[#ECE6DD] pt-4 lg:flex">
        <div className="min-w-[140px] flex-1">
          <div className="text-[30px] font-semibold tracking-[-0.015em] text-[#141210]">
            {renderCurrencyText(formatCompactPrice(data.priceLabel), { iconSize: "digit" })}
          </div>
          {sessionLine && <p className="mt-0.5 text-[16px] text-[#5C544B]">{sessionLine}</p>}
        </div>
        {data.cta.purchaseUrl && (
          <a href={data.cta.purchaseUrl} target="_blank" rel="noopener noreferrer" onClick={onBuy} className="flex h-14 min-w-[220px] flex-1 items-center justify-center rounded-full bg-primary px-7 text-[17px] font-semibold text-white transition-colors hover:bg-primary-hover">
            {data.cta.buyLabel}
          </a>
        )}
        {data.cta.simpleBooking && !bookedState && (
          <button type="button" onClick={() => setBookingOpen(true)} className="flex h-14 min-w-[220px] flex-1 items-center justify-center rounded-full bg-primary px-7 text-[17px] font-semibold text-white transition-colors hover:bg-primary-hover">
            {data.cta.simpleBooking.label ?? "Записаться"}
          </button>
        )}
        {data.cta.simpleBooking && bookedState && (
          <Link
            href={bookedState.href}
            data-testid="event-booked-state"
            className="flex min-h-14 min-w-[220px] flex-1 items-center justify-center rounded-full border border-primary bg-[#FFE8DC] px-5 py-2 text-center text-[15px] font-semibold leading-snug text-[#141210]"
          >
            {bookedState.text}
          </Link>
        )}
      </div>

          {data.cta.phones && data.cta.phones.length > 0 && (
            <CallActionButton
              phones={data.cta.phones}
              subtitle={data.title}
              className="mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-full px-5 border border-[rgba(20,18,16,0.18)] bg-transparent text-[rgba(20,18,16,0.65)] transition-colors hover:border-[#141210] hover:text-[#141210]"
              onClick={() =>
                void postAnalyticsEvent({
                  eventType: "CTA_CLICK",
                  entityType: "EVENT",
                  entityId: data.id,
                  vertical: "CITY",
                  citySlug: data.citySlug,
                  meta: { source: "detail", section: "afisha", targetAction: "call" },
                })
              }
            >
              <PhoneIcon className="h-5 w-5" aria-hidden />
              <span className="text-[15px] font-semibold">Позвонить</span>
            </CallActionButton>
          )}

      {data.cta.simpleBooking && bookedState && onBookOther && (
        <button
          type="button"
          onClick={() => setBookingOpen(true)}
          className="mt-3 self-start text-[14px] font-medium text-[rgba(20,18,16,0.65)] underline underline-offset-4 hover:text-[#141210]"
        >
          Записаться на другое время
        </button>
      )}

        {data.cta.simpleBooking && (
          <EventSimpleBookingModal
            open={bookingOpen}
            onOpenChange={setBookingOpen}
            eventTitle={data.title}
            eventImageUrl={data.media?.posterUrl}
            eventVenue={data.venue?.name}
            eventAddress={data.venue?.address}
            eventCategory={data.categoryLabel}
            priceLabel={data.priceLabel}
            booking={data.cta.simpleBooking}
            isAuthenticated={isAuthenticated}
            onBooked={onBooked}
            initialSessionId={initialSessionId}
          />
        )}

      {data.ownerEditHref && <div className="mt-3"><OwnerEditDropdown eventId={data.id} /></div>}
    </div>
  );
}
