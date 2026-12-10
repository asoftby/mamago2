"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { useAuthMe } from "@/features/birthday/builder/hooks/useAuthMe";
import { applyGuestDayScenarioAndAnnounce } from "@/lib/my-plan/applyGuestDayScenario";
import { buildAuthUrl } from "@/lib/auth/redirectTo";
import { appendMyPlanOpenToHref } from "@/lib/my-plan/myPlanOpenIntent";
import { useMyPlan } from "../hooks/useMyPlan";
import type { PlanItemWithActivity } from "../types/event";
import { PlanMainContent } from "./PlanMainContent";
import { DayScenarioScreen } from "./dayScenario/DayScenarioScreen";
import { useDayScenarioFlag } from "../hooks/useDayScenarioEnabled";
import { useOptionalCity } from "@/contexts/CityContext";

interface MyPlanPanelContentProps {
  open: boolean;
  layout?: "default" | "desktop";
  onRequestClose: () => void;
}

function isCurrentOrFuturePlanItem(
  item: PlanItemWithActivity,
  todayIso: string,
  nowMs: number,
): boolean {
  // Past days are viewable in full ("what happened yesterday"); only today hides started items.
  if (item.date < todayIso) return true;
  if (item.date > todayIso || item.startsAt == null) return true;

  const startsAtMs =
    item.startsAt instanceof Date
      ? item.startsAt.getTime()
      : new Date(item.startsAt).getTime();

  // Invalid/unknown time should not make a plan item disappear.
  return Number.isNaN(startsAtMs) || startsAtMs >= nowMs;
}

export function MyPlanPanelContent({
  open,
  layout = "default",
  onRequestClose,
}: MyPlanPanelContentProps) {
  /** DAY_SCENARIO_ENGINE_ENABLED: `null` until the config answers, so a guest never sees the flag-off screen flash. */
  const dayScenarioFlag = useDayScenarioFlag();
  const dayScenarioEnabled = dayScenarioFlag === true;
  const city = useOptionalCity()?.citySlug ?? "minsk";
  // Where a guest's sign-in comes back to: the page they were on, with My Plan open (not a hard-coded home page).
  const pathname = usePathname();
  const {
    isLoading,
    accessPhase,
    children,
    selectedChildIds,
    setSelectedChildIds,
    selectedAgeRanges,
    setSelectedAgeRanges,
    selectedPlanDate,
    setSelectedPlanDate,
    planItemsByDate,
    scenarioStatusByDate,
    planSummary,
    serverConfirmedPlanDates,
    todayIso,
    markSlotSaved,
    clearSlotSaved,
    ideas,
    ideasLoading,
    ideasCount,
    addIdeaToPlan,
    removeIdea,
    planSuggestions,
    suggestionsLoading,
    addActivityToPlanFromSuggestion,
    refetchPlanForDate,
    refetchPlanSummary,
  } = useMyPlan();

  const { isAuthenticated, isLoading: authMeLoading } = useAuthMe();

  const [isDateLoading, setIsDateLoading] = useState(false);
  const [nowMs, setNowMs] = useState(Date.now);

  useEffect(() => {
    if (!open) return;
    const tick = () => setNowMs(Date.now());
    const timer = window.setInterval(tick, 30_000);
    return () => window.clearInterval(timer);
  }, [open]);
  const effectiveSelectedPlanDate = selectedPlanDate;
  const handleChangeDate = setSelectedPlanDate;

  const visiblePlanItemsByDate = useMemo(() => {
    const next: Record<string, PlanItemWithActivity[]> = {};

    for (const [date, items] of Object.entries(planItemsByDate)) {
      const visibleItems = items.filter((item) =>
        isCurrentOrFuturePlanItem(item, todayIso, nowMs),
      );
      if (visibleItems.length > 0 || date === effectiveSelectedPlanDate) {
        next[date] = visibleItems;
      }
    }

    return next;
  }, [effectiveSelectedPlanDate, nowMs, planItemsByDate, todayIso]);

  // A day a guest built with «Собрать день» and saved before the FULL-PAGE sign-in (/login never runs the post-auth
  // pipeline): saved here, once, as soon as the widget opens for a signed-in user.
  useEffect(() => {
    if (!open || !isAuthenticated || authMeLoading || !dayScenarioEnabled) return;
    void applyGuestDayScenarioAndAnnounce().catch((error) => {
      console.error("[my-plan] guest day scenario recovery failed", error);
    });
  }, [open, isAuthenticated, authMeLoading, dayScenarioEnabled]);

  /** Подтягиваем план с сервера при открытии и при смене даты — только для авторизованных */
  useEffect(() => {
    if (!open || !isAuthenticated) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      setIsDateLoading(true);
      void refetchPlanForDate(effectiveSelectedPlanDate).finally(() => {
        if (!cancelled) setIsDateLoading(false);
      });
    });
    return () => {
      cancelled = true;
    };
  }, [open, isAuthenticated, effectiveSelectedPlanDate, refetchPlanForDate]);

  if (authMeLoading || (!isAuthenticated && dayScenarioFlag === null)) {
    return (
      <div className="flex min-h-[320px] flex-1 items-center justify-center">
        <div className="px-6 text-center">
          <div className="mx-auto mb-4 h-8 w-8 animate-spin rounded-full border-2 border-gray-300 border-t-primary" />
          <p className="text-gray-600">Загружаем ваш план...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated && dayScenarioEnabled) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <DayScenarioScreen audience="guest" city={city} todayIso={todayIso} initialDate={todayIso} onBack={onRequestClose} onClose={onRequestClose} />
      </div>
    );
  }

  // The day scenario is the only way to pick a day. With its flag off (the kill switch) a guest gets a plain
  // introduction to My Plan and a way to sign in, not a "this is unavailable" dead end.
  if (!isAuthenticated) {
    return (
      <div className="flex min-h-[320px] flex-1 items-center justify-center px-6 text-center">
        <div className="max-w-sm">
          <p className="m-0 text-[18px] font-semibold">Мой план</p>
          <p className="mb-4 mt-2 text-[15px] text-gray-600">
            Отмечайте события и места для семьи, и они соберутся здесь по дням. Войдите, чтобы план сохранился на всех ваших устройствах.
          </p>
          <div className="flex flex-col items-center gap-2">
            <a href={buildAuthUrl({ redirectTo: appendMyPlanOpenToHref(pathname || "/") })} className="inline-flex min-h-11 items-center rounded-full bg-neutral-900 px-5 font-semibold text-white no-underline">
              Войти или зарегистрироваться
            </a>
            <button type="button" onClick={onRequestClose} className="inline-flex min-h-11 items-center rounded-full px-5 font-semibold text-neutral-700">
              Не сейчас
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (isLoading || accessPhase === "loading") {
    return (
      <div className="flex items-center justify-center flex-1 min-h-[320px]">
        <div className="text-center px-6">
          <div className="h-8 w-8 rounded-full border-2 border-gray-300 border-t-primary animate-spin mx-auto mb-4" />
          <p className="text-gray-600">Загружаем ваш план...</p>
        </div>
      </div>
    );
  }

  return (
    <PlanMainContent
      layout={layout}
      selectedDate={effectiveSelectedPlanDate}
      onChangeDate={handleChangeDate}
      planItemsByDate={visiblePlanItemsByDate}
      scenarioStatusByDate={scenarioStatusByDate}
      nearestPlanDate={planSummary?.nearestDate ?? null}
      nearestPlanCount={planSummary?.nearestCount ?? 0}
      nearestPlanItems={planSummary?.nearestItems ?? []}
      currentWeekItems={planSummary?.currentWeekItems ?? []}
      currentWeekItemsCount={planSummary?.currentWeekItemsCount ?? 0}
      serverPlanSnapshotConfirmed={serverConfirmedPlanDates.includes(effectiveSelectedPlanDate)}
      todayIso={todayIso}
      onAddItemToPlan={markSlotSaved}
      childrenList={children.map((c) => ({ id: c.id, name: c.name, birthDate: c.birthDate }))}
      selectedChildIds={selectedChildIds}
      onChangeSelectedChildIds={setSelectedChildIds}
      selectedAgeRanges={selectedAgeRanges}
      onChangeSelectedAgeRanges={setSelectedAgeRanges}
      ideas={ideas}
      ideasLoading={ideasLoading}
      ideasCount={ideasCount}
      onAddIdeaToPlan={addIdeaToPlan}
      onRemoveIdea={removeIdea}
      planSuggestions={planSuggestions}
      suggestionsLoading={suggestionsLoading}
      onAddSuggestionToPlan={addActivityToPlanFromSuggestion}
      onRemoveItemFromPlan={clearSlotSaved}
      dateLoading={isDateLoading}
      onRequestClose={onRequestClose}
    />
  );
}
