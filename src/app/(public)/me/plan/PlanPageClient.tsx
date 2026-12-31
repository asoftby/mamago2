"use client";

import { TelegramReminder } from "@/components/shared/TelegramReminder";
import Link from "next/link";
import { PageSlide } from "@/components/shared/PageSlide";
import { PlanTabs } from "@/components/account/PlanTabs";
import type { EventCardCta } from "@/lib/event/eventCardCta";
import React, { useCallback, useEffect, useState, useMemo, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { showFamilyUi, type FamilyView } from "@/features/my-plan/lib/planVisibilityView";
import type { ExternalParticipationState, ExternalParticipationKind } from "@/features/my-plan/lib/externalParticipation";
import type { PlanBookingState } from "@/server/family/planBookingPure";
import { Container } from "@/components/ui/Container";
import { PlanCalendar, invalidatePlanDayMarkers } from "@/features/plan-calendar";
import { PlanPersonFilter, planPersonFilterOptions } from "@/features/my-plan/components/PlanPersonFilter";
import { useSharedPlanAudienceFilters } from "@/features/my-plan/hooks/useSharedPlanAudienceFilters";
import { filterVisiblePlanEntries, type PlanPersonSelection } from "@/features/my-plan/lib/filterPlanEntriesByPerson";
import { PlanDayList } from "./PlanDayList";
import { useGuestDayRecovery, useMemberDayScenario } from "./PlanDayScenario";
import { PlanNextCard, PlanStatusView, sortUpcoming, useUpcomingItems } from "./PlanUpcoming";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Calendar } from "@/components/ui/calendar";
import { ownerColor } from "@/features/plan-calendar/lib/ownerColor";
import { getLocalDateKey } from "@/lib/date/localDateKey";
import { usePlanDayCounts } from "@/features/plan-calendar/usePlanDayCounts";
import { CalendarDatesIcon, CloseIcon } from "@/components/icons/solar";
import { PlanProfileCompletionGate } from "./PlanProfileCompletionGate";
import type { PlanActivityPublicAvailability } from "@/lib/plan/publicVisibility";
import {
  ExperienceCheckIn,
  type ExperienceCheckInCandidate,
  type ExperienceCheckInState,
} from "./ExperienceCheckIn";
import { ManualPlanEntryDialog } from "./ManualPlanEntryDialog";
import { PlanNewTaskDialog } from "./PlanNewTaskDialog";
import { PlanStickyCounter } from "@/features/my-plan/components/PlanStickyCounter";
import { MY_PLAN_REFETCH_DATE_EVENT } from "@/lib/my-plan/myPlanOpenIntent";
import { addDays, monthMatrix, startOfWeek, todayKey } from "@/lib/date/dateKey";
import {
  shouldFetchCalendarWeek,
  calendarWeekForRefetch,
  upsertCalendarWeekItem,
  scenarioStatusesAfterManualSave,
  scenarioStatusesAfterManualCancel,
} from "@/features/my-plan/lib/familyCalendarNavigation";
import {
  filterFamilyCalendarItems,
  findFamilyCalendarConflictIds,
} from "@/features/my-plan/lib/familyCalendar";
import { toast } from "@/lib/toast";

export type SerializedPlanItem = {
  id: string;
  source: "CATALOG" | "TELEGRAM_FORWARD" | "MANUAL";
  entryType: "EVENT" | "ACTIVITY" | "TASK" | null;
  date: string;
  /** Raw, authoritative source time — never mutated to reflect a Scenario
   * override. Presentation should read `effectiveStartsAt` instead. */
  startsAt: string | null;
  /** Time to display: `startsAt` if set, else a Scenario-assigned override
   * for this item, else null (untimed). See `resolveMyPlanItemEffectiveTime`. */
  effectiveStartsAt: string | null;
  endsAt: string | null;
  dueAt: string | null;
  dueHasTime: boolean;
  activityId: string | null;
  offerId?: string | null;
  recurrenceSeriesId?: string | null;
  recurrenceDate?: string | null;
  offer?: { id: string; slug: string | null; title: string; place: { city: { slug: string } | null } | null } | null;
  /** Место, маршрут, предложение или статья; у записей, добавленных на клиенте, до перезагрузки нет. */
  link?: { kind: "place" | "route" | "offer" | "article"; href: string | null } | null;
  title: string | null;
  childId: string | null;
  assigneeUserId?: string | null;
  childName: string | null;
  locationText: string | null;
  notes: string | null;
  tags?: string[];
  reminderEnabled?: boolean | null;
  coverImageUrl: string | null;
  /** Family Core M4b. Absent on items added client-side before a reload (= own, shared). */
  visibility?: "PRIVATE" | "FAMILY";
  status?: "PROPOSED" | "CONFIRMED" | "CANCELLED";
  authorId?: string;
  authorName?: string | null;
  /** Family Core M6: safe booking state (never contains contacts). */
  booking?: PlanBookingState | null;
  externalParticipation?: ExternalParticipationState | null;
  /** Version for edit-conflict checks (ISO). */
  updatedAt?: string;
  planAvailability?: PlanActivityPublicAvailability;
  activity: {
    id: string;
    slug: string | null;
    title: string;
    type: string;
    coverImageUrl: string | null;
    ageLabel: string | null;
    categoryLabel: string | null;
    priceLabel: string | null;
    venueName: string | null;
    venueAddress: string | null;
    externalKind?: ExternalParticipationKind | null;
    /** Events only: registration / ticket action (absent on items added client-side). */
    cta?: EventCardCta | null;
  } | null;
};

type Props = {
  initialItems: SerializedPlanItem[];
  /** Non-null only for a family with 2+ active adults (flag FAMILY_CORE_READS on). */
  familyView?: FamilyView | null;
  currentUserId: string;
  initialSelectedDate: string;
  initialRange: { from: string; to: string };
  familyChildren: Array<{ id: string; name: string }>;
  familyAdults: Array<{ id: string; name: string; avatarUrl?: string | null }>;
  accountDisplayName?: string | null;
  /** date -> Scenario status; absent entries mean no Scenario exists yet. */
  scenarioStatusByDate?: Record<string, "ready" | "changed">;
  experienceCandidates?: ExperienceCheckInCandidate[];
  recentExperiences?: ExperienceCheckInState[];
  feedbackV1Enabled?: boolean;
};

function itemForCacheMessage(item: SerializedPlanItem): string {
  return item.source === "MANUAL" ? "Календарь обновлён" : "План обновлён";
}

const PLAN_VIEWS = [
  { value: "date", label: "По датам" },
  { value: "status", label: "По статусу" },
] as const;

export function PlanPageClient({
  initialItems,
  familyView = null,
  currentUserId,
  initialSelectedDate,
  initialRange,
  familyChildren,
  familyAdults,
  accountDisplayName,
  scenarioStatusByDate = {},
  experienceCandidates = [],
  recentExperiences = [],
  feedbackV1Enabled = false,
}: Props) {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const [selectedDate, setSelectedDate] = useState(initialSelectedDate);
  // The server resolved a different ?date= (e.g. «Открыть весь план» from the widget while already here).
  const [seenInitialDate, setSeenInitialDate] = useState(initialSelectedDate);
  if (seenInitialDate !== initialSelectedDate) {
    setSeenInitialDate(initialSelectedDate);
    setSelectedDate(initialSelectedDate);
  }
  const [itemsByWeek, setItemsByWeek] = useState<Record<string, SerializedPlanItem[]>>({
    [initialRange.from]: initialItems,
  });
  const [scenarioStatuses, setScenarioStatuses] = useState(scenarioStatusByDate);
  const [loadingWeek, setLoadingWeek] = useState<string | null>(null);
  const pendingWeekRequests = useRef(new Map<string, AbortController>());
  useEffect(() => {
    const pending = pendingWeekRequests.current;
    return () => {
      for (const controller of pending.values()) controller.abort();
      pending.clear();
    };
  }, []);
  const { filters: audienceFilters, update: updateAudienceFilters } = useSharedPlanAudienceFilters(currentUserId);
  const includedPeople = audienceFilters.include;
  const excludedPeople = audienceFilters.exclude;
  const [manualDialogOpen, setManualDialogOpen] = useState(false);
  const [newTaskOpen, setNewTaskOpen] = useState(false);
  const [editingManualItem, setEditingManualItem] = useState<SerializedPlanItem | null>(null);
  const [view, setView] = useState<"date" | "status">("date");
  // Месяц на телефоне: null — закрыт, иначе дата показанного месяца.
  const [month, setMonth] = useState<string | null>(null);
  // Растёт по нажатию «Сегодня»: лента встаёт на сегодня, даже если её пролистали.
  const [todayJump, setTodayJump] = useState(0);
  const familyUi = showFamilyUi(familyView);
  // Single audience source of truth: obsolete legacy scope must not silently
  // narrow entries when the visible participant chips say "Все доступные".
  // Server data is the source of truth after a refresh (e.g. after a conflict).
  useEffect(() => {
    setItemsByWeek({ [initialRange.from]: initialItems });
  }, [initialItems, initialRange.from]);

  const items = useMemo(() => Object.values(itemsByWeek).flat(), [itemsByWeek]);
  const visibleItems = items;

  const loadWeek = useCallback(async (date: string, options: { force?: boolean; invalidate?: boolean } = {}) => {
    const from = startOfWeek(date);
    const pending = pendingWeekRequests.current;
    if (!options.force && !shouldFetchCalendarWeek(itemsByWeek, date)) return;
    const previous = pending.get(from);
    if (previous && !options.invalidate) return;
    // A mutation may arrive during a request started before the answer. Cancel
    // that request so it cannot overwrite the fresh participation state.
    previous?.abort();
    const controller = new AbortController();
    pending.set(from, controller);
    const to = addDays(from, 6);
    setLoadingWeek(from);
    try {
      const response = await fetch(`/api/plan/calendar?from=${from}&to=${to}`, { signal: controller.signal, cache: "no-store" });
      const payload = await response.json() as {
        items?: SerializedPlanItem[];
        scenarioStatusByDate?: Record<string, "ready" | "changed">;
      };
      if (pending.get(from) !== controller || controller.signal.aborted) return;
      if (!response.ok || !payload.items) throw new Error("calendar_load_failed");
      setItemsByWeek((current) => ({ ...current, [from]: payload.items! }));
      setScenarioStatuses((current) => ({ ...current, ...(payload.scenarioStatusByDate ?? {}) }));
    } catch {
      if (pending.get(from) === controller && !controller.signal.aborted) toast.error("Не удалось загрузить неделю");
    } finally {
      if (pending.get(from) === controller) {
        pending.delete(from);
        setLoadingWeek(current => current === from ? (pending.keys().next().value ?? null) : current);
      }
    }
  }, [itemsByWeek]);

  const selectDate = useCallback((date: string) => {
    setSelectedDate(date);
    const params = new URLSearchParams(searchParams.toString());
    params.set("date", date);
    params.delete("focus");
    // Shallow update: keeps ?date= in the URL without re-running the server page.
    window.history.replaceState(window.history.state, "", `${pathname}?${params.toString()}`);
    void loadWeek(date, { force: true });
  }, [loadWeek, pathname, searchParams]);

  useEffect(() => {
    const refreshCurrentWeek = () => {
      if (document.visibilityState === "visible") {
        void loadWeek(selectedDate, { force: true });
      }
    };
    window.addEventListener("focus", refreshCurrentWeek);
    document.addEventListener("visibilitychange", refreshCurrentWeek);
    return () => {
      window.removeEventListener("focus", refreshCurrentWeek);
      document.removeEventListener("visibilitychange", refreshCurrentWeek);
    };
  }, [loadWeek, selectedDate]);

  // The bell and the manual status menu emit the same date-specific mutation
  // event as the overlay. Keep the full-page week cache in sync as well.
  useEffect(() => {
    const refreshAffectedWeek = (event: Event) => {
      const date = (event as CustomEvent<{ date?: unknown }>).detail?.date;
      const from = calendarWeekForRefetch(itemsByWeek, selectedDate, date, new Set(pendingWeekRequests.current.keys()));
      if (from) void loadWeek(from, { force: true, invalidate: true });
    };
    window.addEventListener(MY_PLAN_REFETCH_DATE_EVENT, refreshAffectedWeek);
    return () => window.removeEventListener(MY_PLAN_REFETCH_DATE_EVENT, refreshAffectedWeek);
  }, [itemsByWeek, selectedDate, loadWeek]);

  const itemsByDate = useMemo(() => {
    return visibleItems.reduce<Record<string, SerializedPlanItem[]>>((acc, item) => {
      if (!acc[item.date]) acc[item.date] = [];
      acc[item.date].push(item);
      return acc;
    }, {});
  }, [visibleItems]);

  const toSelection = (value: string): PlanPersonSelection | null =>
    value.startsWith("adult:") ? { kind: "adult", id: value.slice("adult:".length) } :
    value.startsWith("child:") ? { kind: "child", id: value.slice("child:".length) } : null;
  const selection = {
    include: includedPeople.map(toSelection).filter((p): p is PlanPersonSelection => p !== null),
    exclude: excludedPeople.map(toSelection).filter((p): p is PlanPersonSelection => p !== null),
    // The «Все доступные / Мои личные / Общие» tabs are hidden for now: do not narrow by a stored value.
    visibility: "ALL" as const,
  };
  // The server returns only records accessible to the current account.
  // The local participant/scope selection can only narrow that set.
  const focusItemId = searchParams.get("focus");
  const dayItems = filterVisiblePlanEntries(itemsByDate[selectedDate] ?? [], selection);
  // A deep link may target a visible item hidden by the local person filter.
  const focusedItem = focusItemId ? (itemsByDate[selectedDate] ?? []).find((item) => item.id === focusItemId) : undefined;
  const displayedDayItems = focusedItem && !dayItems.some((item) => item.id === focusedItem.id)
    ? [...dayItems, focusedItem]
    : dayItems;
  const participantNameById = new Map<string, string>([
    ...familyAdults.map((adult) => [`adult:${adult.id}`, adult.name] as const),
    ...familyChildren.map((child) => [`child:${child.id}`, child.name] as const),
  ]);
  const conflictIds = useMemo(() => findFamilyCalendarConflictIds(dayItems), [dayItems]);
  const upcoming = useUpcomingItems(itemsByWeek);
  const upcomingItems = useMemo(() => sortUpcoming(upcoming ?? []), [upcoming]);
  const visibleUpcoming = filterVisiblePlanEntries(upcomingItems, selection);
  const monthRange = useMemo(() => {
    const weeks = monthMatrix(month ?? selectedDate);
    return { from: weeks[0]![0]!, to: weeks[weeks.length - 1]![6]! };
  }, [month, selectedDate]);
  const monthMarkers = usePlanDayCounts(monthRange, { enabled: month !== null, scope: "all" });

  // После выбранного дня — следующие дни с записями, одной лентой.
  const laterDays = [...new Set(visibleUpcoming.filter((item) => item.date > selectedDate).map((item) => item.date))];

  const openDay = (date: string) => {
    selectDate(date);
    setView("date");
  };

  const dayScenario = useMemberDayScenario({
    date: selectedDate, items: itemsByDate[selectedDate] ?? [], selectedPeople: includedPeople, familyChildren, onOpenDate: selectDate,
  });
  useGuestDayRecovery(openDay);

  const replaceCachedItem = useCallback((saved: SerializedPlanItem) => {
    setItemsByWeek((current) => upsertCalendarWeekItem(current, saved));
    invalidatePlanDayMarkers();
    setScenarioStatuses((current) => scenarioStatusesAfterManualSave(current, editingManualItem, saved));
    selectDate(saved.date);
    toast(itemForCacheMessage(saved), { duration: 2000 });
  }, [editingManualItem, selectDate]);

  const handleRemoveItem = (itemId: string) => {
    const removed = items.find((item) => item.id === itemId);
    if (removed) {
      setScenarioStatuses((current) => scenarioStatusesAfterManualCancel(current, removed));
    }
    invalidatePlanDayMarkers();
    setItemsByWeek((current) => Object.fromEntries(
      Object.entries(current).map(([week, weekItems]) => [week, weekItems.filter((item) => item.id !== itemId)]),
    ));
  };

  const openCreate = () => {
    setNewTaskOpen(true);
  };

  const openEdit = (item: SerializedPlanItem) => {
    setEditingManualItem(item);
    setManualDialogOpen(true);
  };

  const handleVisibilityChange = (
    itemId: string,
    next: { visibility: "PRIVATE" | "FAMILY"; updatedAt: string },
  ) => {
    invalidatePlanDayMarkers();
    setItemsByWeek((current) => Object.fromEntries(Object.entries(current).map(([week, weekItems]) => [week, weekItems.map((i) => i.id === itemId ? { ...i, ...next } : i)])));
  };

  // Кнопка месяца стоит в строке календаря, рядом со стрелками, в обоих видах.
  const calendarToggle = (
    <button
      type="button"
      onClick={() => setMonth(month === null ? selectedDate : null)}
      aria-label={month === null ? "Календарь на месяц" : "Закрыть календарь"}
      aria-expanded={month !== null}
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#F6F1E9] text-[#141210] aria-expanded:bg-primary aria-expanded:text-white"
    >
      {month === null ? <CalendarDatesIcon className="h-5 w-5" /> : <CloseIcon className="h-5 w-5" />}
    </button>
  );
  const today = todayKey();
  const todayLink = selectedDate === today ? null : (
    <button
      type="button"
      onClick={() => {
        selectDate(today);
        setMonth(null);
        setTodayJump((jump) => jump + 1);
      }}
      className="relative text-[14px] font-normal leading-5 text-[#141210] bg-[linear-gradient(90deg,transparent_1.75px,#141210_1.75px,#141210_3.25px,transparent_3.25px)] bg-[length:5px_1px] bg-left-bottom [background-repeat:round_no-repeat] pb-0.5 before:absolute before:-inset-3"
    >
      Сегодня
    </button>
  );

  return (
    <div className="min-h-screen bg-white">
      <PlanProfileCompletionGate />

      {/* Кнопка «+» снаружи: во время въезда она не должна уезжать со страницей. */}
      <PageSlide nested={false}>
        <Container className="pb-10 pt-2 max-lg:px-6 lg:pt-4">
          <div className="grid items-start gap-x-10 gap-y-4 lg:grid-cols-[minmax(0,1fr)_380px]">
            <div className="flex min-w-0 flex-col gap-4">
              <PlanTabs current="plan" />
              <TelegramReminder />
              <SegmentedControl aria-label="Как показать план" options={PLAN_VIEWS} value={view} onChange={setView} />
              <PlanPersonFilter
                options={planPersonFilterOptions([
                  ...familyAdults.map((adult) => ({ value: `adult:${adult.id}`, label: adult.name, avatarUrl: adult.avatarUrl })),
                  ...familyChildren.map((child) => ({ value: `child:${child.id}`, label: child.name })),
                ])}
                selectedValues={includedPeople}
                onAudienceChange={({ include, exclude }) => updateAudienceFilters({ ...audienceFilters, include, exclude })}
                excludedValues={excludedPeople}
              />
              <div className="[&:not(:has(*))]:hidden">
                <ExperienceCheckIn
                  candidates={experienceCandidates}
                  recentExperiences={recentExperiences}
                  feedbackV1Enabled={feedbackV1Enabled}
                  onOpenVisits={() => router.push("/me/plan/history")}
                />
              </div>

              {view === "date" ? (
                <>
                  {month === null ? (
                    <PlanCalendar key={todayJump} value={selectedDate} onChange={selectDate} variant="page" markerScope="all" headerAction={calendarToggle} headerNote={todayLink} />
                  ) : (
                    <Calendar
                      value={new Date(`${selectedDate}T00:00:00`)}
                      markers={Object.fromEntries(Object.entries(monthMarkers).map(([day, owners]) => [day, owners.map(ownerColor)]))}
                      onMonthChange={(shown) => setMonth(getLocalDateKey(shown))}
                      onChange={(date) => {
                        if (!date) return;
                        selectDate(getLocalDateKey(date));
                        setMonth(null);
                      }}
                      headerAction={calendarToggle}
                      headerNote={todayLink}
                    />
                  )}
                  {loadingWeek != null ? <span role="status" className="block text-xs text-neutral-500">Загрузка…</span> : null}
                  <PlanDayList
                    date={selectedDate}
                    items={displayedDayItems}
                    focusItemId={focusItemId}
                    participantNameById={participantNameById}
                    onRemove={handleRemoveItem}
                    familyView={familyUi ? familyView : null}
                    onVisibilityChange={handleVisibilityChange}
                    onEditManual={openEdit}
                    conflictIds={conflictIds}
                    scenarioStatus={scenarioStatuses[selectedDate]}
                    headingMenu={dayScenario.menu}
                    footer={dayScenario.entry}
                  />
                  {laterDays.map((date) => (
                    <PlanDayList
                      key={date}
                      date={date}
                      items={visibleUpcoming.filter((item) => item.date === date)}
                      participantNameById={participantNameById}
                      onRemove={handleRemoveItem}
                      familyView={familyUi ? familyView : null}
                      onVisibilityChange={handleVisibilityChange}
                      onEditManual={openEdit}
                      conflictIds={findFamilyCalendarConflictIds(visibleUpcoming.filter((item) => item.date === date))}
                      scenarioStatus={scenarioStatuses[date]}
                    />
                  ))}
                </>
              ) : upcoming === null ? (
                <span role="status" className="block text-sm text-neutral-500">Загрузка…</span>
              ) : (
                <PlanStatusView items={visibleUpcoming} onOpen={openDay} />
              )}

              <Link
                href="/me/plan/history"
                className="mx-auto mt-2 flex min-h-11 w-fit items-center px-3 text-sm font-medium text-[var(--text-muted)] hover:text-[var(--text-main)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                История визитов →
              </Link>
            </div>

            <aside className="hidden lg:sticky lg:top-24 lg:block">
              <PlanNextCard items={visibleUpcoming} onOpen={openDay} />
            </aside>
          </div>
        </Container>
      </PageSlide>

      {/* Кнопка «Новое дело». Под открытым диалогом не показываем. */}
      <div aria-hidden className="h-28" />
      {!newTaskOpen && !manualDialogOpen ? <PlanStickyCounter floating onAdd={openCreate} /> : null}

      <PlanNewTaskDialog
        open={newTaskOpen}
        onOpenChange={setNewTaskOpen}
        date={selectedDate}
        familyChildren={familyChildren}
        onSaved={(date) => {
          setNewTaskOpen(false);
          invalidatePlanDayMarkers();
          selectDate(date);
        }}
      />

      <ManualPlanEntryDialog
        open={manualDialogOpen}
        onOpenChange={setManualDialogOpen}
        date={selectedDate}
        familyChildren={familyChildren}
        item={editingManualItem}
        currentUserId={currentUserId}
        onSaved={replaceCachedItem}
        onConflict={() => {
          setManualDialogOpen(false);
          setEditingManualItem(null);
          toast.error("Запись уже изменили. Показываем свежую версию — повторите действие.");
          router.refresh();
        }}
      />

    </div>
  );
}
