"use client";

import { useState } from "react";
import Link from "next/link";
import { Bell, CalendarClock, MapPin, Trash2, Wallet } from "@/components/icons/solar";
import { useOptionalCity } from "@/contexts/CityContext";
import { DEFAULT_CITY_SLUG } from "@/lib/city/resolveCityContext";
import { publicActivityPath } from "@/lib/business/eventPublicLink";
import { requestPlanRefetchForDate } from "@/lib/my-plan/myPlanOpenIntent";
import { toast } from "@/lib/toast";
import { ExternalParticipationStatus } from "./ExternalParticipationStatus";
import { trackExternalParticipationClick } from "../lib/externalParticipationClient";
import { EventCardCtaButton } from "@/components/events/EventCardCtaButton";
import { useExternalParticipationNow } from "../hooks/useExternalParticipationNow";
import { planEventRowPresentation } from "../lib/planEventRowPresentation";
import { planEntryDisplay } from "../lib/planEntryDisplay";
import type { PlanItemWithActivity } from "../types/event";
import { resolvePlanItemCategory, type PlanItemCategoryKey } from "../lib/planItemCategory";
import { PlanItemCategoryPicker, PlanItemCategoryTile } from "./PlanItemCategoryIcon";
import { isEditableNote, planItemLinkKind } from "../lib/planItemLink";

interface PlanItemRowProps {
  item: PlanItemWithActivity;
  /** Удаление с отложенным откатом (5 с, обратный отсчёт) — реализует родитель. */
  onRemove: () => void;
  /** Перенос на другую дату; не передан → кнопки «Перенести» нет (маршруты, места). */
  onMove?: () => void;
  /** Открыть событие внутри модалки плана (слайд); не передан → ссылка на страницу события. */
  onOpen?: () => void;
  /** Имя ребёнка, для кого пункт. При отсутствии имени подпись скрыта. */
  participantLabel?: string | null;
  /** Creator of a shared entry, distinct from its assigned participant. */
  authorLabel?: string | null;
}

export type PlanItemVisualKind = "event" | "note";

/** A catalog card or a note: by the link to a catalog entity, not by the entry's source. */
export function planItemVisualKind(
  item: Parameters<typeof planItemLinkKind>[0],
): PlanItemVisualKind {
  return planItemLinkKind(item) === null ? "note" : "event";
}

const twoLineTitleStyle = {
  display: "-webkit-box",
  WebkitLineClamp: 2,
  WebkitBoxOrient: "vertical" as const,
  overflow: "hidden",
} as const;

export function PlanItemRow({ item, onRemove, onMove, onOpen, participantLabel, authorLabel }: PlanItemRowProps) {
  const cityCtx = useOptionalCity();
  const city = cityCtx?.citySlug ?? DEFAULT_CITY_SLUG;
  const activityDetailHref = item.activity?.id && item.eventPublic !== false
    ? publicActivityPath(item.activity.id, city, item.activity.slug)
    : null;
  const { title, poster, time } = planEntryDisplay(item);
  const now = useExternalParticipationNow(item.date, item.externalParticipation);
  const event = planEventRowPresentation(item, now);
  const isManual = item.source === "MANUAL";
  const linked = planItemLinkKind(item) !== null;
  const editable = isEditableNote(item);
  // Тап по карточке: событие mamaGo → его страница; свой пункт → страница плана на этот день.
  const openHref = activityDetailHref ?? (isManual ? `/me/plan?date=${item.date}` : null);

  const isCatalogEvent = planItemVisualKind(item) === "event";
  const [category, setCategory] = useState<PlanItemCategoryKey>(() =>
    resolvePlanItemCategory(item.category, title),
  );

  const showPoster = isCatalogEvent && Boolean(poster);
  const showReminder = Boolean(item.reminderEnabled && (item.startsAt ?? item.effectiveStartsAt));

  const changeCategory = async (next: PlanItemCategoryKey) => {
    const previous = category;
    setCategory(next);
    if (!isManual || !item.updatedAt) return;
    try {
      const res = await fetch(`/api/plan/manual/${item.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          category: next,
          expectedUpdatedAt: new Date(item.updatedAt).toISOString(),
        }),
      });
      if (!res.ok) throw new Error(String(res.status));
      requestPlanRefetchForDate(item.date);
    } catch {
      setCategory(previous);
      toast.error("Не удалось изменить значок");
    }
  };

  const titleClassName = "text-[15px] font-semibold leading-[1.3] tracking-[-.01em] text-[var(--mp-tx)] [overflow-wrap:anywhere]";

  const secondaryActions = (
    <div className={event ? "relative z-10 flex shrink-0 flex-col items-center self-start" : "relative z-10 flex shrink-0 items-center self-center"}>
          {onMove ? (
            <button
              type="button"
              onClick={onMove}
              aria-label={`Перенести «${title}»`}
              title="Перенести"
              className="flex h-11 w-11 items-center justify-center rounded-full text-[var(--mp-tx2)] outline-none transition-colors hover:bg-[var(--mp-soft)] hover:text-[var(--mp-tx)] focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              <CalendarClock className="h-[18px] w-[18px]" aria-hidden />
            </button>
          ) : null}
          <button
            type="button"
            onClick={onRemove}
            aria-label={`Убрать «${title}» из плана`}
            title="Удалить"
            className="flex h-11 w-11 items-center justify-center rounded-full text-[var(--mp-tx2)] outline-none transition-colors hover:bg-danger-soft hover:text-danger focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            <Trash2 className="h-[18px] w-[18px]" aria-hidden />
          </button>
        </div>
  );

  return (
    <article className="group relative rounded-[22px] border border-[#d6e4f3] bg-[#eaf2fb] py-3 pl-3.5 pr-2 transition-colors hover:border-[#b9cfe8] focus-within:border-[#b9cfe8]">
      <div className="flex items-start gap-3.5">

        {showPoster ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={poster!}
            alt=""
            className="h-[50px] w-[50px] shrink-0 rounded-full border border-[#cbdcef] object-cover"
          />
        ) : isCatalogEvent ? (
          <PlanItemCategoryTile category={category} round />
        ) : !isManual || linked ? (
          <PlanItemCategoryTile category={category} round />
        ) : (
          <PlanItemCategoryPicker round value={category} onChange={(next) => void changeCategory(next)} className="relative z-10" />
        )}

        <div className="min-w-0 flex-1">
          {onOpen && (linked || editable) ? (
            <button
              type="button"
              onClick={onOpen}
              className={`${titleClassName} text-left after:absolute after:inset-0 after:content-['']`}
              style={twoLineTitleStyle}
            >
              {title}
            </button>
          ) : openHref ? (
            <Link
              href={openHref}
              className={`${titleClassName} no-underline after:absolute after:inset-0 after:content-['']`}
              style={twoLineTitleStyle}
            >
              {title}
            </Link>
          ) : (
            <span className={titleClassName} style={twoLineTitleStyle}>
              {title}
            </span>
          )}

          <div className="mp-font-meta mt-[3px] flex min-w-0 flex-wrap items-center gap-1.5 text-[12px] leading-4 tracking-[.02em] text-[var(--mp-tx2)]">
            <span className={event ? "min-w-0 text-[14px] font-semibold tabular-nums text-[var(--mp-tx)]" : "min-w-0 tabular-nums"}>{event?.timeLabel ?? time ?? "Весь день"}</span>
            {participantLabel?.trim() && participantLabel.trim() !== "Вся семья" ? (
              <>
                <span aria-hidden>·</span>
                <span className="min-w-0 truncate">{participantLabel}</span>
              </>
            ) : null}
            {authorLabel ? (
              <span className="min-w-0 truncate">· Добавил(а) {authorLabel}</span>
            ) : null}
            {item.scenarioId ? (
              <span className="inline-flex shrink-0 items-center gap-1 text-[var(--mp-ac-dark)]">
                <span aria-hidden>·</span>
                <span aria-hidden>✦</span>
                <span>от mamaGo</span>
              </span>
            ) : null}
            {showReminder ? (
              <span className="inline-flex shrink-0 items-center gap-1">
                <span aria-hidden>·</span>
                <Bell className="h-3 w-3" aria-hidden />
                <span>Напоминание</span>
              </span>
            ) : null}
          </div>
          {event ? (
            <div className="mt-2 space-y-1.5 text-[13px] leading-[1.4] text-[var(--mp-tx)]">
              <div className="flex items-start gap-1.5">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--mp-tx2)]" aria-hidden />
                <div className="min-w-0 [overflow-wrap:anywhere]">
                  {event.venueName ? <div>{event.venueName}</div> : null}
                  {event.address ? <div className="text-[var(--mp-tx2)]">{event.address}</div> : !event.venueName ? <div className="text-[var(--mp-tx2)]">Место не указано</div> : null}
                </div>
              </div>
              {event.price ? (
                <div className="flex items-center gap-1.5">
                  <Wallet className="h-3.5 w-3.5 shrink-0 text-[var(--mp-tx2)]" aria-hidden />
                  {event.price}
                </div>
              ) : null}
            </div>
          ) : item.locationText ? (
            <div className="mt-1 text-[13px] text-[var(--mp-tx2)] [overflow-wrap:anywhere]">{item.locationText}</div>
          ) : null}
        </div>

        {secondaryActions}
      </div>
      {event && (event.status || event.needsSession && onMove || event.cta || event.phone) ? (
        <div className="relative z-10 mt-2 flex items-center justify-between gap-2 border-t border-[#d6e4f3] pt-2">
          <div className={`min-w-0 flex-1 text-[13px] leading-snug [overflow-wrap:anywhere] ${event.confirmed ? "font-semibold text-[var(--success-hover)]" : "font-medium text-[var(--mp-tx)]"}`}>
            {event.needsSession && onMove ? "Сеанс не выбран" : event.external ? <ExternalParticipationStatus unavailableLabel={event.registrationUnavailable ? "Запись недоступна" : undefined} state={event.external} planItemId={item.id} date={item.date} editable={event.externalEditable} /> : event.status}
          </div>
          {event.needsSession && onMove ? (
            <button type="button" onClick={onMove} className="inline-flex h-10 shrink-0 items-center rounded-full bg-primary px-3 text-[13px] font-semibold text-primary-foreground">Выбрать сеанс</button>
          ) : event.cta && item.activity ? (
            <EventCardCtaButton eventId={item.activity.id} eventTitle={title} cta={event.cta} variant="plan" externalConfirmed={event.external?.confirmed}
              planItemId={item.id} planOccurrence={{ date: item.date, startsAt: event.external ? event.external.startsAt : (item.startsAt ?? item.effectiveStartsAt)?.toISOString() ?? null }}
              onBooked={() => requestPlanRefetchForDate(item.date)} />
          ) : event.phone ? (
            <a href={event.phone} onClick={() => trackExternalParticipationClick({ planItemId: item.id, activityId: item.activity!.id, date: item.date, startsAt: event.external?.startsAt })} className="inline-flex h-10 shrink-0 items-center rounded-full bg-primary px-3 text-[13px] font-semibold text-primary-foreground">{event.external?.confirmed ? "Записаться ещё" : "Записаться"}</a>
          ) : event.registrationUnavailable && activityDetailHref ? (
            <Link href={activityDetailHref} className="inline-flex h-10 shrink-0 items-center rounded-full border bg-white px-3 text-[13px] font-semibold">
              Подробнее
            </Link>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}
