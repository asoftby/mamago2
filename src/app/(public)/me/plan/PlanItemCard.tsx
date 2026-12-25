"use client";

import { formatVenueAddressForPublicDisplay as publicAddress } from "@/lib/event/formatVenueAddressForDisplay";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CalendarDays, StickyNote, Wallet } from "lucide-react";
import { toast } from "@/lib/toast";
import { publicActivityPath } from "@/lib/business/eventPublicLink";
import { renderCurrencyText } from "@/components/icons/BelarusianRubleIcon";
import { formatHHMM } from "@/lib/formatters/date";
import { planEntryDisplay } from "@/features/my-plan/lib/planEntryDisplay";
import { removePlanEntry } from "@/features/my-plan/lib/removePlanEntry";
import { resolvePlanItemCategoryLabel } from "@/features/my-plan/lib/planItemMeta";
import {
  authorCaption,
  shouldRefreshAfter,
  showFamilyUi,
  visibilityErrorMessage,
  type FamilyView,
} from "@/features/my-plan/lib/planVisibilityView";
import { bookingCaption } from "@/server/family/planBookingPure";
import { canEditExternalParticipation } from "@/features/my-plan/lib/externalParticipation";
import { useExternalParticipationNow } from "@/features/my-plan/hooks/useExternalParticipationNow";
import { ExternalParticipationStatus } from "@/features/my-plan/components/ExternalParticipationStatus";
import { EventCardCtaButton } from "@/components/events/EventCardCtaButton";
import { planCardCta } from "@/features/my-plan/lib/planCardCta";
import { getLocalDateKey } from "@/lib/date/localDateKey";
import type { SerializedPlanItem } from "./PlanPageClient";
import { buildFamilyCalendarItemPresentation } from "@/features/my-plan/lib/familyCalendar";

export type VisibilityChange = (
  itemId: string,
  next: { visibility: "PRIVATE" | "FAMILY"; updatedAt: string },
) => void;

export function PlanItemCard({
  item,
  onRemove,
  familyView = null,
  onVisibilityChange,
  onEdit,
  hasConflict = false,
  participantName,
}: {
  item: SerializedPlanItem;
  onRemove: (id: string) => void;
  familyView?: FamilyView | null;
  onVisibilityChange?: VisibilityChange;
  onEdit?: (item: SerializedPlanItem) => void;
  hasConflict?: boolean;
  participantName?: string;
}) {
  const router = useRouter();
  const [removing, setRemoving] = useState(false);
  const [changingVisibility, setChangingVisibility] = useState(false);
  const [recurrenceOpen, setRecurrenceOpen] = useState(false);
  const [recurrencePending, setRecurrencePending] = useState(false);
  const familyUi = showFamilyUi(familyView);
  const currentUserId = familyView?.currentUserId ?? "";
  const isPrivate = familyUi && item.visibility === "PRIVATE";
  const isOwn = !item.authorId || item.authorId === currentUserId;
  const caption = familyUi ? authorCaption(item, currentUserId) : null;
  const presentation = buildFamilyCalendarItemPresentation(item);
  const entryDisplay = planEntryDisplay(item);
  const title = entryDisplay.title;
  const image = entryDisplay.poster;
  const category = presentation.isCatalog
    ? resolvePlanItemCategoryLabel(item.activity)
    : null;
  const time = entryDisplay.time;
  const endTime = formatHHMM(item.endsAt) || null;
  const price = item.activity?.priceLabel ?? null;
  const venueName = presentation.isCatalog ? item.activity?.venueName ?? null : presentation.locationLabel;
  const venueAddress = presentation.isCatalog ? item.activity?.venueAddress ?? null : null;
  /** Under-title meta: start time (always) · place · price. Booking badge is separate status. */
  const placeLabel = venueName ?? (publicAddress(venueAddress) || null);
  const unavailable = presentation.isCatalog && (
    item.planAvailability === "business_disabled" ||
    item.planAvailability === "missing_activity"
  );

  const href = item.offerId && item.offer?.slug
    ? `/${item.offer.place?.city?.slug ?? "minsk"}/offers/${item.offer.slug}`
    : item.activityId && !unavailable
      ? publicActivityPath(item.activityId, "minsk", item.activity?.slug)
      : null;

  // Timed events without a booking and manual notes have no booking badge, so
  // entryDisplay.time must stay in the meta line independently of bookingCaption.
  const timeLabel = time
    ? `${time}${endTime ? `–${endTime}` : ""}`
    : (!presentation.isCatalog ? "Весь день" : null);
  const metaParts = [timeLabel, placeLabel].filter(Boolean) as string[];
  const hasMeta = metaParts.length > 0 || Boolean(price);
  const bookingConfirmed = item.booking?.status === "CONFIRMED" && !item.booking.sessionUnavailable;
  const now = useExternalParticipationNow(item.date, item.externalParticipation);
  const today = getLocalDateKey(now);
  const external = !unavailable && item.status !== "CANCELLED" && !["NEW", "CONFIRMED", "COMPLETED"].includes(item.booking?.status ?? "") ? item.externalParticipation : null;
  const externalEditable = Boolean(external && canEditExternalParticipation(item.date, external.startsAt, now));
  const externalUnavailable = !unavailable && item.status !== "CANCELLED" &&
    item.date >= today && Boolean(item.activity?.externalKind) &&
    item.externalParticipation === null && !["NEW", "CONFIRMED", "COMPLETED"].includes(item.booking?.status ?? "");
  const cardCta = externalUnavailable || (external && !externalEditable) ? null : planCardCta({
    cta: item.activity?.cta,
    bookingStatus: item.booking?.status ?? null,
    unavailable,
    itemStatus: item.status ?? null,
    date: item.date,
    todayKey: today,
  });


  const handleRemove = async () => {
    if (removing) return;
    setRemoving(true);
    try {
      const res = await removePlanEntry(item);
      if (res.status === 409) {
        toast.error(visibilityErrorMessage("conflict"));
        router.refresh();
        return;
      }
      if (!res.ok) throw new Error("plan_remove_failed");
      onRemove(item.id);
      toast("Убрано из плана", { duration: 2000 });
    } catch {
      toast.error("Не удалось удалить");
    } finally {
      setRemoving(false);
    }
  };

  const cancelRecurrence = async (scope: "THIS" | "FUTURE" | "ALL") => {
    if (recurrencePending) return;
    if (scope === "THIS") {
      setRecurrenceOpen(false);
      await handleRemove();
      return;
    }
    setRecurrencePending(true);
    try {
      const response = await fetch(`/api/plan/manual/recurring/occurrence/${encodeURIComponent(item.id)}`, {
        method: "DELETE", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope, expectedUpdatedAt: item.updatedAt }),
      });
      if (response.status === 409) {
        toast.error("Серия изменилась. Обновите календарь.");
        router.refresh();
        return;
      }
      if (!response.ok) throw new Error("cancel_failed");
      setRecurrenceOpen(false);
      // A series action may change several weeks. Full refresh drops stale
      // week caches and day markers, unlike deleting one local card.
      window.location.reload();
    } catch {
      toast.error("Не удалось изменить повторения");
    } finally {
      setRecurrencePending(false);
    }
  };

  const handleVisibility = async () => {
    if (changingVisibility) return;
    const next = isPrivate ? "FAMILY" : "PRIVATE";
    setChangingVisibility(true);
    try {
      const res = await fetch(`/api/plan/items/${item.id}/visibility`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          visibility: next,
          ...(item.updatedAt ? { expectedUpdatedAt: item.updatedAt } : {}),
        }),
      });
      const data = (await res.json().catch(() => null)) as
        | { error?: string; item?: { visibility: "PRIVATE" | "FAMILY"; updatedAt: string } }
        | null;
      if (!res.ok || !data?.item) {
        toast.error(visibilityErrorMessage(data?.error));
        if (shouldRefreshAfter(data?.error)) router.refresh();
        return;
      }
      onVisibilityChange?.(item.id, { visibility: data.item.visibility, updatedAt: data.item.updatedAt });
      toast(next === "FAMILY" ? "Теперь видно семье" : "Теперь видите только вы", { duration: 2000 });
    } catch {
      toast.error(visibilityErrorMessage(null));
    } finally {
      setChangingVisibility(false);
    }
  };

  const imageNode = (
    <div
      className="h-[118px] w-[176px] shrink-0 overflow-hidden rounded-[14px] max-sm:h-[72px] max-sm:w-[72px] max-sm:rounded-[12px]"
      style={{ background: "#EEE8DE" }}
    >
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={image}
          alt={title}
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.025]"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center px-4 text-center">
          <span
            className="font-mono text-[10px] uppercase tracking-[0.12em]"
            style={{ color: "rgba(20,18,16,.45)" }}
          >
            mamaGo
          </span>
        </div>
      )}
    </div>
  );

  const showCatalogMedia = presentation.isCatalog;
  const restBorder = showCatalogMedia || isPrivate ? "var(--border)" : "#D6E4F3";

  return (
    <article
      className={showCatalogMedia
        ? "group grid grid-cols-[176px_minmax(0,1fr)_auto] items-center gap-5 rounded-[22px] border p-[14px] transition-[border-color,transform] duration-200 max-sm:grid-cols-[72px_minmax(0,1fr)_auto] max-sm:gap-3 max-sm:p-3"
        : "group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 rounded-[22px] border p-4 transition-[border-color] duration-200"}
      style={{
        background: isPrivate ? "#F3EFE7" : showCatalogMedia ? "var(--surface-subtle)" : "#EAF2FB",
        borderColor: restBorder,
      }}
      onMouseEnter={(event) => {
        event.currentTarget.style.borderColor = showCatalogMedia ? "var(--text-main)" : "#B9CFE8";
      }}
      onMouseLeave={(event) => {
        event.currentTarget.style.borderColor = restBorder;
      }}
    >
      {showCatalogMedia && href ? (
        <Link href={href} aria-label={`Открыть «${title}»`}>
          {imageNode}
        </Link>
      ) : showCatalogMedia ? imageNode : null}

      <div className="flex min-w-0 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span
            aria-label={presentation.isCatalog ? "Событие" : "Заметка"}
            title={presentation.isCatalog ? "Событие" : "Заметка"}
            className={
              presentation.isCatalog
                ? "inline-flex h-7 w-7 items-center justify-center rounded-lg bg-brand-soft text-primary"
                : "inline-flex h-7 w-7 items-center justify-center rounded-lg"
            }
            style={
              presentation.isCatalog
                ? undefined
                : { color: "#C98A19", background: "#FFF4D9" }
            }
          >
            {presentation.isCatalog ? <CalendarDays size={14} /> : <StickyNote size={14} />}
          </span>
          {category && (
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-primary">
              {category}
            </span>
          )}
          {isPrivate && (
            <span
              className="inline-flex items-center gap-1 text-[11px]"
              style={{ color: "rgba(20,18,16,.62)" }}
            >
              <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="4" y="11" width="16" height="10" rx="2" />
                <path d="M8 11V7a4 4 0 0 1 8 0v4" />
              </svg>
              Видите только вы
            </span>
          )}
          {item.recurrenceSeriesId && (
            <span className="rounded-full bg-white px-2 py-1 text-[11px] text-neutral-600">
              Повторяется
            </span>
          )}
          {caption && (
            <span className="text-[11px]" style={{ color: "rgba(20,18,16,.62)" }}>
              {caption}
            </span>
          )}
          {item.booking && (
            <span
              className="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium"
              style={
                bookingConfirmed
                  ? { background: "var(--success-soft)", color: "var(--success-hover)" }
                  : { background: "rgba(20,18,16,.06)", color: "rgba(20,18,16,.78)" }
              }
            >
              {bookingCaption(item.booking)}
            </span>
          )}
          {item.booking?.expiredContacts?.phone && (
            <a
              href={`tel:${item.booking.expiredContacts.phone.replace(/[^\d+]/g, "")}`}
              className="rounded-full bg-white px-2 py-1 text-[11px] text-neutral-700 underline"
            >
              Позвонить
            </a>
          )}
          {item.booking?.expiredContacts?.messageUrl && (
            <a
              href={item.booking.expiredContacts.messageUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-full bg-white px-2 py-1 text-[11px] text-neutral-700 underline"
            >
              Написать
            </a>
          )}
          {unavailable && (
            <span
              className="font-mono text-[10px] uppercase tracking-[0.08em]"
              style={{ color: "#D6342B" }}
            >
              снято
            </span>
          )}
          {!presentation.isCatalog ? (
            <span className="rounded-full bg-white px-2 py-1 text-[11px] text-neutral-600">
              {presentation.personLabel}
            </span>
          ) : null}
        </div>

        {href ? (
          <Link href={href} className="min-w-0 no-underline">
            <h3
              className="font-display line-clamp-2 text-[22px] leading-[1.08] tracking-[-0.015em] max-sm:text-[17px]"
              style={{ margin: 0, color: "#141210" }}
            >
              {title}
            </h3>
          </Link>
        ) : (
          <h3
            className="font-display line-clamp-2 text-[22px] leading-[1.08] tracking-[-0.015em] max-sm:text-[17px]"
            style={{ margin: 0, color: "#141210" }}
          >
            {title}
          </h3>
        )}

        {hasMeta && (
          <span
            className="mt-0.5 inline-flex min-w-0 flex-wrap items-baseline gap-x-[0.35em] text-[13px] max-sm:text-[11px]"
            style={{ color: "rgba(20,18,16,.58)" }}
          >
            {metaParts.map((part, index) => (
              <span key={`m${index}`} className="inline-flex min-w-0 items-baseline gap-x-[0.35em]">
                {index > 0 ? <span aria-hidden="true">·</span> : null}
                <span className="truncate">{part}</span>
              </span>
            ))}
            {price ? (
              <span className="inline-flex shrink-0 items-baseline gap-x-[0.35em]">
                {metaParts.length > 0 ? <span aria-hidden="true">·</span> : null}
                <Wallet className="h-3.5 w-3.5 self-center" aria-hidden />
                {price === "Бесплатно" ? (
                  price
                ) : (
                  renderCurrencyText(price, { iconSize: "sm" })
                )}
              </span>
            ) : null}
          </span>
        )}
        {participantName?.trim() && participantName.trim() !== "Вся семья" ? <span className="mt-0.5 text-[12px] font-medium text-[#6B6258]">{participantName}</span> : null}
        {hasConflict ? (
          <span className="text-xs font-medium text-amber-700">Пересекается по времени</span>
        ) : null}
        {externalUnavailable ? <span className="text-[13px] text-neutral-500">Уточнить сеанс</span> : null}
        {external || cardCta && item.activityId ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            {external ? <ExternalParticipationStatus state={external} planItemId={item.id} date={item.date} editable={externalEditable} /> : null}
            {cardCta && item.activityId ? (
            <EventCardCtaButton
              eventId={item.activityId}
              planItemId={item.id}
              planOccurrence={{ date: item.date, startsAt: external ? external.startsAt : item.startsAt }}
              externalConfirmed={external?.confirmed} variant="plan"
              eventTitle={title}
              cta={cardCta}
              onBooked={() => router.refresh()}
            />) : null}
          </div>
        ) : null}
      </div>

      <div className="flex h-full min-w-[54px] flex-col items-end justify-between py-1 max-sm:min-w-[34px]">
        {presentation.canEdit && item.status !== "PROPOSED" && onEdit ? (
          <button
            type="button"
            onClick={() => onEdit(item)}
            className="min-h-9 rounded-full px-2 text-xs font-medium text-primary"
          >
            Изменить
          </button>
        ) : href ? (
          <Link
            href={href}
            aria-label={`Перейти к «${title}»`}
            className="flex h-9 w-9 items-center justify-center rounded-full text-[22px] leading-none no-underline transition-transform hover:translate-x-1 max-sm:h-8 max-sm:w-8 max-sm:text-[18px]"
            style={{ color: "#141210" }}
          >
            →
          </Link>
        ) : (
          <span className="h-9 w-9 max-sm:h-8 max-sm:w-8" />
        )}

        {familyUi && isOwn && item.status !== "PROPOSED" && (
          <button
            type="button"
            onClick={handleVisibility}
            disabled={changingVisibility}
            className="text-[11px]"
            style={{
              color: "var(--primary)",
              cursor: changingVisibility ? "default" : "pointer",
            }}
          >
            {changingVisibility ? "…" : isPrivate ? "Поделиться с семьёй" : "Сделать личным"}
          </button>
        )}

        {item.source !== "TELEGRAM_FORWARD" && item.status !== "PROPOSED" ? (
          <button
            type="button"
            onClick={() => item.recurrenceSeriesId ? setRecurrenceOpen(true) : void handleRemove()}
            disabled={removing}
            className="text-[11px] opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
            style={{
              color: "rgba(20,18,16,.48)",
              cursor: removing ? "default" : "pointer",
            }}
          >
            {removing ? "Удаляем…" : item.source === "MANUAL" ? "Отменить" : "Убрать"}
          </button>
        ) : null}
      </div>
      <Dialog open={recurrenceOpen} onOpenChange={setRecurrenceOpen}>
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle>Отменить повторение</DialogTitle>
            <DialogDescription>Выберите, какие дела убрать из плана.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <button type="button" disabled={recurrencePending || removing}
              onClick={() => void cancelRecurrence("THIS")}
              className="min-h-11 rounded-xl border px-4 text-left text-sm font-medium">
              Только это дело
            </button>
            {(!familyView || isOwn) && (
              <>
                <button type="button" disabled={recurrencePending}
                  onClick={() => void cancelRecurrence("FUTURE")}
                  className="min-h-11 rounded-xl border px-4 text-left text-sm font-medium">
                  Это и следующие
                </button>
                <button type="button" disabled={recurrencePending}
                  onClick={() => void cancelRecurrence("ALL")}
                  className="min-h-11 rounded-xl border px-4 text-left text-sm font-medium text-red-700">
                  Всю серию
                </button>
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </article>
  );
}
