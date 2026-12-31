"use client";

import { formatVenueAddressForPublicDisplay as publicAddress } from "@/lib/event/formatVenueAddressForDisplay";
import Link from "next/link";
import { trackExternalParticipationClick } from "../../lib/externalParticipationClient";
import { EventCardCtaButton } from "@/components/events/EventCardCtaButton";
import { requestPlanRefetchForDate } from "@/lib/my-plan/myPlanOpenIntent";
import { useExternalParticipationNow } from "../../hooks/useExternalParticipationNow";
import { planEventRowPresentation } from "../../lib/planEventRowPresentation";
import { ExternalLink } from "@/components/icons/solar";
import { useOptionalCity } from "@/contexts/CityContext";
import { publicActivityPath } from "@/lib/business/eventPublicLink";
import { DEFAULT_CITY_SLUG } from "@/lib/city/resolveCityContext";
import { resolveActivityParticipationCta } from "@/lib/plan/resolveActivityParticipationCta";
import { planEntryDisplay } from "../../lib/planEntryDisplay";
import { formatPlanCardPrice } from "../../lib/planPagePresentation";
import { resolveActivityAddress } from "../../lib/formatActivityAddress";
import { formatPlanAgeLabel } from "../../lib/formatPlanAgeLabel";
import type { PlanItemWithActivity } from "../../types/event";
import { CatalogPreviewScreen, PREVIEW_PRIMARY, PreviewFooterButtons, type PreviewRow } from "../CatalogPreviewScreen";

function formatEventDate(dateISO: string): string {
  const label = new Date(`${dateISO}T12:00:00`).toLocaleDateString("ru-RU", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/**
 * Экран события внутри модалки «Мой план»: фото, где и когда, главная кнопка
 * (билет / запись), «Перенести» и «Удалить из плана». Выезжает справа, как «Новое дело».
 * Вёрстка — общий CatalogPreviewScreen; здесь только данные события.
 */
export function PlanEventScreen({
  item,
  onBack,
  onRemove,
  onMove,
  onNavigate,
}: {
  item: PlanItemWithActivity;
  onBack: () => void;
  onRemove: () => void;
  /** Нет → кнопки «Перенести» нет (для события без возможности переноса). */
  onMove?: () => void;
  /** Вызывается перед внутренним переходом по ссылке — закрыть модалку плана. */
  onNavigate?: () => void;
}) {
  const cityCtx = useOptionalCity();
  const city = cityCtx?.citySlug ?? DEFAULT_CITY_SLUG;
  const activity = item.activity;
  const { title, poster, time } = planEntryDisplay(item);
  const now = useExternalParticipationNow(item.date, item.externalParticipation);
  const event = item.eventCta !== undefined ? planEventRowPresentation(item, now) : null;
  const address = resolveActivityAddress(activity);
  const placeTitle = activity?.place?.title?.trim() || activity?.venue?.title?.trim() || null;
  const street = [publicAddress(address.streetAddressLabel, address.cityLabel), address.metroLabel].filter(Boolean).join(" · ");
  const detailHref = activity && item.eventPublic !== false ? publicActivityPath(activity.id, city, activity.slug) : null;
  const cta = activity ? resolveActivityParticipationCta(activity, city) : null;
  const ctaHref = event ? null : cta?.href ?? detailHref;
  const price = activity ? formatPlanCardPrice(activity) : null;
  const isClass = activity?.type === "COURSE";

  const displayTime = event?.timeLabel ?? time;
  const rows: PreviewRow[] = [{ icon: "date", primary: `${formatEventDate(item.date)}${displayTime ? ` · ${displayTime}` : ""}`, secondary: activity?.eventCategory?.nameRu ?? undefined }];
  if (placeTitle || street) rows.push({ icon: "place", primary: placeTitle ?? street, secondary: placeTitle && street ? street : undefined });

  return (
    <CatalogPreviewScreen
      back="План"
      onBack={onBack}
      badge={isClass ? "Занятие" : "Из афиши"}
      tone={isClass ? "class" : "event"}
      fromScenario={Boolean(item.scenarioId)}
      coverUrl={poster}
      title={title}
      ageLabel={formatPlanAgeLabel(activity?.ageLabel)}
      rows={rows}
      note={event?.status ?? null}
      linkSlot={
        detailHref ? (
          <Link
            href={detailHref}
            onClick={onNavigate}
            className="mx-auto mt-3.5 flex min-h-11 w-fit items-center gap-2 rounded-xl px-2.5 text-[15.5px] font-bold text-[var(--mp-ac-dark)] no-underline transition-colors hover:text-[var(--mp-ac)]"
          >
            <ExternalLink className="h-[17px] w-[17px]" aria-hidden />
            Открыть в афише
          </Link>
        ) : null
      }
      footer={
        <>
          <PreviewFooterButtons onRemove={onRemove} onMove={onMove} />
          {event?.needsSession && onMove ? (
            <button type="button" className={PREVIEW_PRIMARY} onClick={onMove}>Выбрать сеанс</button>
          ) : event?.cta && activity ? (
            <EventCardCtaButton eventId={activity.id} eventTitle={title} cta={event.cta} externalConfirmed={event.external?.confirmed}
              planItemId={item.id} planOccurrence={{ date: item.date, startsAt: event.external ? event.external.startsAt : (item.startsAt ?? item.effectiveStartsAt)?.toISOString() ?? null }}
              onBooked={() => { requestPlanRefetchForDate(item.date); onBack(); }} />
          ) : event?.phone ? (
            <a href={event.phone} onClick={() => trackExternalParticipationClick({ planItemId: item.id, activityId: activity!.id, date: item.date, startsAt: event.external?.startsAt })} className={PREVIEW_PRIMARY}>Позвонить</a>
          ) : ctaHref ? (
            <Link
              href={ctaHref}
              onClick={cta?.external ? undefined : onNavigate}
              {...(cta?.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
              className={PREVIEW_PRIMARY}
            >
              {cta?.label ?? (isClass ? "Записаться на пробное" : "Открыть событие")}
              {cta && price ? <span className="ml-2 text-[14.5px] font-semibold opacity-85">{price}</span> : null}
            </Link>
          ) : null}
        </>
      }
    />
  );
}
