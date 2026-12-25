"use client";

import { formatVenueAddressForPublicDisplay as publicAddress } from "@/lib/event/formatVenueAddressForDisplay";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/lib/toast";
import { publicActivityPath } from "@/lib/business/eventPublicLink";
import { planEntryDisplay } from "@/features/my-plan/lib/planEntryDisplay";
import { removePlanEntry } from "@/features/my-plan/lib/removePlanEntry";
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
import { StatusPill, TimelineRow } from "./PlanTimeline";
import { PlanMoveSheet } from "@/features/my-plan/components/v3/PlanMoveSheet";
import { invalidatePlanDayMarkers } from "@/features/plan-calendar";
import { planStatusOf } from "@/features/my-plan/lib/planStatus";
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
  conflictNote,
  participantName,
  last,
}: {
  item: SerializedPlanItem;
  onRemove: (id: string) => void;
  familyView?: FamilyView | null;
  onVisibilityChange?: VisibilityChange;
  onEdit?: (item: SerializedPlanItem) => void;
  conflictNote?: string;
  participantName?: string;
  last?: boolean;
}) {
  const router = useRouter();
  const [removing, setRemoving] = useState(false);
  const [moving, setMoving] = useState(false);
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
  const time = entryDisplay.time;
  const venueName = presentation.isCatalog ? item.activity?.venueName ?? (item.activityId ? null : item.locationText) : presentation.locationLabel;
  const venueAddress = presentation.isCatalog ? item.activity?.venueAddress ?? null : null;
  /** Under-title meta: start time (always) · place · price. Booking badge is separate status. */
  const placeLabel = venueName ?? (publicAddress(venueAddress) || null);
  const unavailable = presentation.isCatalog && (
    item.planAvailability === "business_disabled" ||
    item.planAvailability === "missing_activity"
  );

  const href = item.offerId && item.offer?.slug && !unavailable
    ? `/${item.offer.place?.city?.slug ?? "minsk"}/offers/${item.offer.slug}`
    : item.activityId && !unavailable
      ? publicActivityPath(item.activityId, "minsk", item.activity?.slug)
      : item.link?.href ?? null;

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

  const status = planStatusOf(item);
  const who = participantName?.trim() || presentation.personLabel;
  const address = publicAddress(venueAddress) || placeLabel;
  const titleClass = "m-0 line-clamp-2 text-[17px] font-semibold leading-6 text-[#141210]";
  // Дела переносятся через «Изменить»; статья читается в любой день.
  const canMove = !presentation.canEdit && item.status !== "PROPOSED" && item.status !== "CANCELLED" && item.date >= today && !unavailable
    && (Boolean(item.activityId) || (item.link != null && item.link.kind !== "article"));
  const action = "min-h-9 text-[13px] font-medium disabled:opacity-60";

  return (
    <article className="group">
      <TimelineRow
        status={status}
        last={last}
        time={time ?? (presentation.isCatalog ? null : <span className="block text-[11px] leading-4">Весь день</span>)}
      >
        {href ? (
          <Link href={href} className="min-w-0 no-underline"><h3 className={titleClass}>{title}</h3></Link>
        ) : (
          <h3 className={titleClass}>{title}</h3>
        )}
        {who ? <span className="text-sm font-medium text-[#3A332B]">{who}</span> : null}
        {conflictNote ? <span className="text-sm font-semibold text-[#A84A22]">{conflictNote}</span> : null}
        {address ? <span className="text-sm leading-snug text-[#5C544B]">{address}</span> : null}
        {isPrivate || item.recurrenceSeriesId || caption || unavailable ? (
          <span className="text-[13px] text-[#6B635A]">
            {[isPrivate ? "Видите только вы" : null, item.recurrenceSeriesId ? "Повторяется" : null, caption].filter(Boolean).join(" · ")}
            {unavailable ? <span className="ml-1 text-[#D6342B]">Снято с публикации</span> : null}
          </span>
        ) : null}
        {item.booking ? (
          <StatusPill status={status} label={bookingConfirmed || item.booking.status === "NEW" && !item.booking.sessionUnavailable ? undefined : bookingCaption(item.booking)} />
        ) : !external && !externalUnavailable ? <StatusPill status={status} /> : null}
        {item.booking?.expiredContacts?.phone || item.booking?.expiredContacts?.messageUrl ? (
          <span className="flex gap-4 text-[13px] font-medium underline">
            {item.booking.expiredContacts.phone ? <a href={`tel:${item.booking.expiredContacts.phone.replace(/[^\d+]/g, "")}`}>Позвонить</a> : null}
            {item.booking.expiredContacts.messageUrl ? <a href={item.booking.expiredContacts.messageUrl} target="_blank" rel="noopener noreferrer">Написать</a> : null}
          </span>
        ) : null}
        {externalUnavailable ? <span className="text-[13px] text-neutral-500">Уточнить сеанс</span> : null}
        {external || cardCta && item.activityId ? (
          <div className="mt-1 flex w-full flex-wrap items-center gap-2">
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
        <div className="flex flex-wrap items-center gap-x-4">
          {presentation.canEdit && item.status !== "PROPOSED" && onEdit ? (
            <button type="button" onClick={() => onEdit(item)} className={`${action} text-primary`}>Изменить</button>
          ) : null}
          {canMove ? (
            <button type="button" onClick={() => setMoving(true)} className={`${action} text-primary`}>Перенести</button>
          ) : null}
          {familyUi && isOwn && item.status !== "PROPOSED" ? (
            <button type="button" onClick={handleVisibility} disabled={changingVisibility} className={`${action} text-primary`}>
              {changingVisibility ? "…" : isPrivate ? "Поделиться с семьёй" : "Сделать личным"}
            </button>
          ) : null}
          {item.source !== "TELEGRAM_FORWARD" && item.status !== "PROPOSED" ? (
            <button
              type="button"
              onClick={() => item.recurrenceSeriesId ? setRecurrenceOpen(true) : void handleRemove()}
              disabled={removing}
              className={`${action} text-[#8A8178]`}
            >
              {removing ? "Удаляем…" : item.source === "MANUAL" ? "Отменить" : "Убрать"}
            </button>
          ) : null}
        </div>
      </TimelineRow>
      {moving ? (
        <PlanMoveSheet item={{ ...item, linkedEntity: !item.activityId && item.link != null }} onClose={() => setMoving(false)} onMoved={() => { setMoving(false); invalidatePlanDayMarkers(); }} />
      ) : null}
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
