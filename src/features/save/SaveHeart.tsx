"use client";

import { GUEST_PLAN_EVENT, guestPlanEntry } from "@/lib/my-plan/guestPlan";
import React, { useState, useEffect, useCallback, useRef } from "react";
import { cn } from "@/lib/utils";
import { HeartFilledIcon, HeartIcon } from "@/components/icons/solar";
import { toast } from "@/lib/toast";
import { toastAddedToPlan } from "@/lib/my-plan/toastAddedToPlan";
import { planAddUndo, toastRemovedFromPlan } from "@/lib/my-plan/planUndo";
import { SaveActivityFlowAdaptive } from "@/components/activity/SaveActivityFlowAdaptive";
import type { SaveToPlanResult } from "@/components/activity/SaveToPlanModal";
import type { ActivityTicketSource } from "@/components/activity/ActivityTicketCard";
import type { HomePlanAttribution } from "./planAttribution";
import { persistActivitySave } from "@/features/save/persistActivitySave";
import { useAuthMe } from "@/features/birthday/builder/hooks/useAuthMe";
import { getLocalDateKey } from "@/lib/date/localDateKey";
import { shouldFetchOwnSaveStatus, shouldRefetchAfterFlowClose, shouldFetchEventPlanDates } from "@/features/save/saveStatusFetchGuard";
import { getEventSaveStatusLabel } from "@/lib/event/eventSaveStatusLabel";

type SaveHeartProps = {
  activityId: string;
  /** When set, all save API calls use offerId instead of activityId. */
  offerId?: string;
  activityTitle: string;
  coverImageUrl?: string | null;
  /** Public price/place metadata already available from the card, when present. */
  ticket?: Partial<ActivityTicketSource>;
  /** Если известна единственная дата сеанса, показываем в модалке только её для «В план». */
  eventPlanDateISO?: string | null;
  /** Если активность длительная, используем конец диапазона для state-aware модалки. */
  eventPlanDateEndISO?: string | null;
  source?: string;
  planAttribution?: HomePlanAttribution;
  className?: string;
  iconClassName?: string;
  onSaveChange?: (isSaved: boolean) => void;
  /**
   * Текстовая кнопка вместо сердечка (например «В мой план»): тот же поток сохранения,
   * но подписанная кнопка с зоной нажатия ≥ 44px.
   */
  triggerLabel?: string;
};

function normalizePlanDateISO(value?: string | null): string | undefined {
  if (!value) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return undefined;
  return getLocalDateKey(parsed);
}

export function SaveHeart({
  activityId,
  offerId,
  activityTitle,
  coverImageUrl,
  ticket,
  eventPlanDateISO,
  eventPlanDateEndISO,
  source,
  planAttribution,
  className,
  iconClassName,
  onSaveChange,
  triggerLabel,
}: SaveHeartProps) {
  const { isAuthenticated } = useAuthMe();
  const [flowOpen, setFlowOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isAnimating, setIsAnimating] = useState(false);
  const [eventPlanDateOptions, setEventPlanDateOptions] = useState<string[]>([]);
  const [eventTicket, setEventTicket] = useState<Partial<ActivityTicketSource>>({});
  const hasOpenedOnceRef = useRef(false);
  const [saveStatus, setSaveStatus] = useState({
    isIdea: false,
    inPlan: false,
    inBirthday: false,
    planDate: null as string | null,
    planStartsAt: null as string | null,
    planItemId: null as string | null,
  });

  const isSaved = saveStatus.isIdea || saveStatus.inPlan || saveStatus.inBirthday;
  const SaveIcon = isSaved ? HeartFilledIcon : HeartIcon;
  const specificSavedLabel = offerId ? null : getEventSaveStatusLabel(saveStatus);
  const normalizedEventPlanDateISO = normalizePlanDateISO(eventPlanDateISO);

  const checkSaveStatus = useCallback(async () => {
    if (!shouldFetchOwnSaveStatus(isAuthenticated)) {
      // Гость: «в плане» берётся из записей этого браузера.
      const guest = offerId ? null : guestPlanEntry(activityId);
      setSaveStatus({
        isIdea: false,
        inPlan: Boolean(guest),
        inBirthday: false,
        planDate: guest?.date ?? null,
        planStartsAt: null,
        planItemId: null,
      });
      return;
    }

    try {
      const statusQuery = offerId
        ? `offerId=${encodeURIComponent(offerId)}`
        : `activityId=${encodeURIComponent(activityId)}`;
      const res = await fetch(`/api/save/status?${statusQuery}`);
      if (!res.ok) return;
      const data = await res.json();
      setSaveStatus({
        isIdea: Boolean(data.isIdea),
        inPlan: Boolean(data.inPlan),
        inBirthday: Boolean(data.inBirthday),
        planDate: data.planDate ?? null,
        planStartsAt: data.planStartsAt ?? null,
        planItemId: data.planItemId ?? null,
      });
    } catch (error) {
      console.error("Failed to check save status:", error);
    }
  }, [activityId, offerId, isAuthenticated]);

  useEffect(() => {
    void checkSaveStatus();
    window.addEventListener(GUEST_PLAN_EVENT, checkSaveStatus);
    return () => window.removeEventListener(GUEST_PLAN_EVENT, checkSaveStatus);
  }, [checkSaveStatus]);

  // Обновляем статус только после того, как пользователь реально открыл и закрыл модалку.
  // На первом рендере отдельный эффект выше уже загрузил статус, поэтому повторный GET не нужен.
  useEffect(() => {
    if (flowOpen) {
      hasOpenedOnceRef.current = true;
      return;
    }
    if (!shouldRefetchAfterFlowClose({ flowOpen, hasOpenedOnce: hasOpenedOnceRef.current })) return;
    void checkSaveStatus();
  }, [flowOpen, checkSaveStatus]);

  useEffect(() => {
    // Offers are not Activities: this endpoint only handles event session dates.
    // Avoid a useless API/DB request for every offer card (including guests).
    if (!shouldFetchEventPlanDates(offerId)) return;
    let cancelled = false;
    const loadPlanDates = async () => {
      try {
        const res = await fetch(`/api/save/available-plan-dates?activityId=${activityId}`);
        if (!res.ok) return;
        const payload = (await res.json()) as { dates?: string[]; ticket?: Partial<ActivityTicketSource> };
        if (cancelled) return;
        setEventPlanDateOptions(Array.isArray(payload.dates) ? payload.dates : []);
        // Only public events return details. An offer still uses its own supplied metadata.
        setEventTicket(payload.ticket ?? {});
      } catch {
        if (!cancelled) setEventPlanDateOptions([]);
      }
    };
    void loadPlanDates();
    return () => {
      cancelled = true;
    };
  }, [activityId, offerId]);

  const handlePersist = useCallback(
    async (result: SaveToPlanResult) => {
      setIsLoading(true);
      try {
        const outcome = await persistActivitySave(result, {
          activityId,
          offerId,
          planAttribution,
          title: activityTitle,
          coverImageUrl,
        });

        if (result.action === "plan") {
          toastAddedToPlan(result.dateISO, {
            time: result.time,
            name: activityTitle,
            undo: planAddUndo({
              response: outcome.response ?? null,
              target: offerId ? { offerId } : { activityId, title: activityTitle, coverImageUrl },
              previous: saveStatus.inPlan ? { date: saveStatus.planDate, startsAt: saveStatus.planStartsAt } : null,
              date: result.dateISO,
              onDone: checkSaveStatus,
            }),
          });
        } else if (result.action === "ideas") {
          toast.success("Сохранено в идеи", {
            description: "Вы сможете вернуться к этому позже",
          });
        } else if (result.action === "remove-idea") {
          toast.success("Убрано из идей");
        } else if (result.action === "remove-plan") {
          toastRemovedFromPlan(outcome.restore, checkSaveStatus);
        }

        // checkSaveStatus вызывается через useEffect когда flowOpen станет false —
        // после того как модалка уже закрылась, без мигания.
        onSaveChange?.(true);
        triggerAnimation();
      } catch (e) {
        toast.error("Не получилось выполнить действие", {
          description: "Попробуйте ещё раз",
        });
        throw e;
      } finally {
        setIsLoading(false);
      }
    },
    [activityId, offerId, activityTitle, coverImageUrl, onSaveChange, planAttribution, saveStatus, checkSaveStatus],
  );

  const triggerAnimation = () => {
    setIsAnimating(true);
    setTimeout(() => setIsAnimating(false), 300);
  };

  const handleHeartClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setFlowOpen(true);
  };

  return (
    <>
      {triggerLabel ? (
        <button
          type="button"
          onClick={handleHeartClick}
          disabled={isLoading}
          aria-haspopup="dialog"
          className={cn(
            "inline-flex min-h-11 items-center justify-center rounded-full border border-border bg-white px-4 text-[13px] font-semibold text-foreground transition-colors hover:border-primary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            isSaved && "border-primary text-primary",
            isLoading && "cursor-not-allowed opacity-50",
            className,
          )}
        >
          {triggerLabel === "Сохранить" ? <SaveIcon className="h-5 w-5 shrink-0" /> : null}
          {saveStatus.inPlan || (isSaved && triggerLabel === "Сохранить") ? (specificSavedLabel ?? "Сохранено") : triggerLabel}
        </button>
      ) : (
      <button
        type="button"
        onClick={handleHeartClick}
        disabled={isLoading}
        aria-label={isSaved ? "Изменить сохранение" : "Сохранить в план или в идеи"}
        title={isSaved ? "Изменить сохранение" : "Сохранить"}
        className={cn(
          "group flex h-[40px] w-[40px] items-center justify-center rounded-full bg-white shadow-sm transition-all hover:scale-105 active:scale-95",
          isSaved ? "text-primary" : "text-muted-foreground hover:text-primary",
          isLoading && "cursor-not-allowed opacity-50",
          className,
        )}
      >
        <SaveIcon
          className={cn(
            "h-5 w-5 transition-all duration-300",
            isAnimating && "scale-125",
            iconClassName,
          )}
        />
      </button>
      )}

      <SaveActivityFlowAdaptive
        open={flowOpen}
        onOpenChange={setFlowOpen}
        isAuthenticated={isAuthenticated}
        collectionTarget={offerId ? { offerId } : { activityId }}
        birthdayOfferId={offerId}
        scenario={{
          kind: "quickdate",
          title: activityTitle,
          ticket: {
            ...eventTicket,
            ...ticket,
            title: activityTitle,
            imageUrl: coverImageUrl ?? ticket?.imageUrl ?? null,
            // Omitted fields should fall back to the activity response.
            venue: ticket?.venue ?? eventTicket.venue,
            address: ticket?.address ?? eventTicket.address,
            priceMode: ticket?.priceMode ?? eventTicket.priceMode,
            priceValue: ticket?.priceValue ?? eventTicket.priceValue,
            priceLabel: ticket?.priceLabel ?? eventTicket.priceLabel,
          },
          eventPlanDateISO: normalizedEventPlanDateISO,
          eventPlanDateEndISO: eventPlanDateEndISO ?? undefined,
          eventPlanDateOptions: eventPlanDateOptions,
        }}
        source={source}
        planAttribution={planAttribution}
        onPersist={handlePersist}
        showVisibilityToggle
        isIdea={saveStatus.isIdea}
        inPlan={saveStatus.inPlan}
        planDate={saveStatus.planDate}
        planStartsAt={saveStatus.planStartsAt}
        planItemId={saveStatus.planItemId}
      />
    </>
  );
}
