"use client";

import type { EventCardCta } from "@/lib/event/eventCardCta";
import React, { useCallback, useEffect, useState, useMemo, useRef } from "react";
import Link from "next/link";
import { ArrowRight, Heart } from "lucide-react";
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
import { PlanOverviewDialog } from "./PlanOverviewDialog";
import { PlanProfileCompletionGate } from "./PlanProfileCompletionGate";
import type { PlanActivityPublicAvailability } from "@/lib/plan/publicVisibility";
import {
  ExperienceCheckIn,
  type ExperienceCheckInCandidate,
  type ExperienceCheckInState,
} from "./ExperienceCheckIn";
import { PastPlanArchive } from "./PastPlanArchive";
import type { PastPlanEntry } from "@/server/services/experience/pastPlanEntries.service";
import { ManualPlanEntryDialog } from "./ManualPlanEntryDialog";
import { PlanNewTaskDialog } from "./PlanNewTaskDialog";
import { PlanStickyCounter } from "@/features/my-plan/components/PlanStickyCounter";
import { MY_PLAN_REFETCH_DATE_EVENT } from "@/lib/my-plan/myPlanOpenIntent";
import { addDays, startOfWeek, todayKey } from "@/lib/date/dateKey";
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
import { PLAN_SELF_LABEL, planAudienceLabel } from "@/features/my-plan/lib/planAudienceLabel";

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

export type SerializedIdea = {
  id: string;
  activityId: string;
  createdAt: string;
  activity: {
    id: string;
    title: string;
    coverImageUrl: string | null;
    type: string;
    ageLabel: string | null;
    slug: string | null;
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
  ideaActivityIds: string[];
  childrenAges: number[];
  initialIdeas?: SerializedIdea[];
  /** date -> Scenario status; absent entries mean no Scenario exists yet. */
  scenarioStatusByDate?: Record<string, "ready" | "changed">;
  experienceCandidates?: ExperienceCheckInCandidate[];
  recentExperiences?: ExperienceCheckInState[];
  feedbackV1Enabled?: boolean;
  pastEntries?: PastPlanEntry[];
  pastEntriesHasNext?: boolean;
  pastEntriesPage?: number;
  activeReminder?: {
    id: string;
    title: string;
    body: string;
    ctaLabel: string | null;
    ctaAction: string | null;
    createdAt: string;
    isRead: boolean;
  } | null;
};

function itemForCacheMessage(item: SerializedPlanItem): string {
  return item.source === "MANUAL" ? "Календарь обновлён" : "План обновлён";
}

function pluralizeEvents(n: number) {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return "событие";
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "события";
  return "событий";
}

function formatNearestWeekItem(date: string, todayISO: string): string {
  if (date === todayISO) return "сегодня";
  if (date === addDays(todayISO, 1)) return "завтра";
  const parsed = new Date(`${date}T12:00:00`);
  return parsed.toLocaleDateString("ru-RU", { weekday: "long" });
}

function IdeasRow({ count, onOpenHistory, historyOpen }: { count: number; onOpenHistory: () => void; historyOpen: boolean }) {
  return (
    <>
      <div className="mt-8 mb-3.5 flex items-center gap-3.5" aria-hidden>
        <i className="h-px flex-1 bg-[var(--border-strong)]" />
        <span className="font-serif text-[21px] italic text-[var(--text-muted)]">или без даты</span>
        <i className="h-px flex-1 bg-[var(--border-strong)]" />
      </div>
      <Link
        href="/me/ideas"
        className="group flex min-h-20 w-full items-center gap-3.5 rounded-[22px] border border-[var(--border)] bg-[var(--surface-subtle)] py-3 pr-[18px] pl-3.5 no-underline transition-colors hover:border-[var(--text-main)] hover:bg-white"
      >
        <span className="flex h-[50px] w-[50px] shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Heart className="h-[19px] w-[19px] fill-current" strokeWidth={1.8} aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[17px] font-semibold leading-[1.3] tracking-[-0.01em] text-[var(--text-main)]">
            Мои идеи{count > 0 ? ` · ${count}` : ""}
          </span>
          <span className="mt-0.5 block text-sm text-[var(--text-muted)]">
            {count > 0 ? "Поставьте на свободный день" : "Сохраняйте активности в идеи — они появятся здесь"}
          </span>
        </span>
        <ArrowRight
          className="h-[18px] w-[18px] shrink-0 text-[var(--text-muted)] transition-[transform,color] group-hover:translate-x-[3px] group-hover:text-[var(--brand-active)]"
          aria-hidden
        />
      </Link>
      <button
        type="button"
        aria-controls="past-plan-history"
        aria-expanded={historyOpen}
        onClick={onOpenHistory}
        className="mx-auto mt-[22px] block min-h-11 px-3 text-center text-[13px] font-medium text-[var(--text-muted)] transition-colors hover:text-[var(--text-main)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        История визитов →
      </button>
    </>
  );
}

export function PlanPageClient({
  initialItems,
  familyView = null,
  currentUserId,
  initialSelectedDate,
  initialRange,
  familyChildren,
  familyAdults,
  accountDisplayName,
  initialIdeas = [],
  scenarioStatusByDate = {},
  experienceCandidates = [],
  recentExperiences = [],
  feedbackV1Enabled = false,
  pastEntries = [],
  pastEntriesHasNext = false,
  pastEntriesPage = 0,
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
  const [overviewOpen, setOverviewOpen] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(pastEntriesPage > 0);
  // Pagination links can navigate directly to the archive, including after a reload.
  useEffect(() => {
    if (searchParams.has("historyPage")) setArchiveOpen(true);
  }, [searchParams]);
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
  const audienceLabel = planAudienceLabel(
    includedPeople.map((token) => {
      if (token.startsWith("adult:")) {
        const id = token.slice("adult:".length);
        return id === currentUserId ? PLAN_SELF_LABEL : familyAdults.find((adult) => adult.id === id)?.name ?? "";
      }
      return familyChildren.find((child) => child.id === token.slice("child:".length))?.name ?? "";
    }).filter(Boolean),
    excludedPeople.length > 0,
  );
  const participantNameById = new Map<string, string>([
    ...familyAdults.map((adult) => [`adult:${adult.id}`, adult.name] as const),
    ...familyChildren.map((child) => [`child:${child.id}`, child.name] as const),
  ]);
  const conflictIds = useMemo(() => findFamilyCalendarConflictIds(dayItems), [dayItems]);
  const todayISO = todayKey();
  const selectedWeekStart = startOfWeek(selectedDate);
  const selectedWeekEnd = addDays(selectedWeekStart, 6);
  const weekItems = filterVisiblePlanEntries(visibleItems, selection)
    .filter((item) => item.date >= selectedWeekStart && item.date <= selectedWeekEnd)
    .sort((a, b) => {
      const byDate = a.date.localeCompare(b.date);
      if (byDate !== 0) return byDate;
      return (a.effectiveStartsAt ?? a.startsAt ?? "").localeCompare(
        b.effectiveStartsAt ?? b.startsAt ?? "",
      );
    });
  const selectedWeekByDate = weekItems.reduce<Record<string, SerializedPlanItem[]>>((acc, item) => {
    (acc[item.date] ??= []).push(item);
    return acc;
  }, {});
  const nearestWeekItem =
    weekItems.find((item) => item.date >= todayISO) ?? weekItems[0] ?? null;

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

  const openHistory = () => {
    setArchiveOpen(true);
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        document.getElementById("past-plan-history")?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });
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

  return (
    <div className="min-h-screen bg-white">
      <PlanProfileCompletionGate />

      {/* Шапка в стиле каркаса кабинета (AccountPage), как на /me/ideas. */}
      <Container className="pt-8">
        <header className="min-w-0">
          <h1 className="text-3xl font-semibold tracking-tight text-neutral-950 sm:text-4xl">Мой план</h1>
          <p className="mt-2 max-w-2xl text-neutral-600">
            {weekItems.length > 0 ? "Что у нас на неделе?" : "Неделя пока свободна"}
          </p>
          {/* Явный чек-ин после события, сразу под подзаголовком; модалкой автоматически не открывается.
              Пустая обёртка (нет кандидатов) отступа не даёт. */}
          <div className="max-w-2xl [&:not(:empty)]:mt-4">
            <ExperienceCheckIn
              candidates={experienceCandidates}
              recentExperiences={recentExperiences}
              feedbackV1Enabled={feedbackV1Enabled}
              onOpenVisits={() => setArchiveOpen(true)}
            />
          </div>
        </header>
      </Container>

      {/* Week Calendar */}
      <Container className="pt-6 pb-2">
        <PlanCalendar value={selectedDate} onChange={selectDate} variant="page" markerScope="all" />
        {loadingWeek != null ? <span role="status" className="mt-2 block text-xs text-neutral-500">Загрузка…</span> : null}
        <PlanPersonFilter
          className="mt-3"
          options={planPersonFilterOptions([
            ...familyAdults.map((adult) => ({ value: `adult:${adult.id}`, label: adult.name, avatarUrl: adult.avatarUrl })),
            ...familyChildren.map((child) => ({ value: `child:${child.id}`, label: child.name })),
          ])}
          selectedValues={includedPeople}
          onAudienceChange={({ include, exclude }) => updateAudienceFilters({ ...audienceFilters, include, exclude })}
          excludedValues={excludedPeople}
        />
      </Container>

      {/* Main: day list + ideas row | check-in, week overview, archive */}
      <Container className="pt-6 pb-8">
        <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_380px]">
          <div className="min-w-0">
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
              audienceLabel={audienceLabel}
              scenarioStatus={scenarioStatuses[selectedDate]}
            />
            <IdeasRow count={initialIdeas.length} historyOpen={archiveOpen} onOpenHistory={openHistory} />
          </div>

          {/* На узкой ширине блок идёт перед списком дня (order-first), на десктопе — правая колонка. */}
          <aside className="order-first flex min-w-0 flex-col gap-3.5 lg:order-none lg:sticky lg:top-6">
            <div className="overflow-hidden rounded-[22px] border border-[var(--border)] bg-[var(--surface-subtle)]">
              <button
                type="button"
                onClick={() => weekItems.length > 0 && setOverviewOpen(true)}
                disabled={weekItems.length === 0}
                aria-label={weekItems.length > 0 ? "Открыть обзор недели" : "На этой неделе план пока пуст"}
                className="flex w-full flex-col gap-2 px-[22px] py-5 text-left transition-colors enabled:hover:bg-white/60 disabled:cursor-default"
              >
                <span className="font-mono text-[11.5px] uppercase tracking-[.14em] text-[var(--text-muted)]">
                  На этой неделе
                </span>
                <span className="font-sans text-[27px] font-normal leading-tight text-[var(--text-main)]">
                  {weekItems.length === 0 ? "Нет событий" : `${weekItems.length} ${pluralizeEvents(weekItems.length)}`}
                </span>
                {weekItems.length > 0 && (
                  <span className="inline-flex items-center gap-2 text-[13px] font-semibold text-primary">
                    Посмотреть все <span aria-hidden="true">→</span>
                  </span>
                )}
              </button>
            </div>
          </aside>
        </div>
      </Container>

      {archiveOpen && (
        <Container>
          <PastPlanArchive
            entries={pastEntries}
            hasNext={pastEntriesHasNext}
            page={pastEntriesPage}
            selectedDate={selectedDate}
            onClose={() => setArchiveOpen(false)}
          />
        </Container>
      )}

      <PlanOverviewDialog
        open={overviewOpen}
        onOpenChange={setOverviewOpen}
        itemsByDate={selectedWeekByDate}
        totalItems={weekItems.length}
        totalDays={Object.keys(selectedWeekByDate).length}
        onRemove={handleRemoveItem}
        familyView={familyUi ? familyView : null}
        onVisibilityChange={handleVisibilityChange}
        onOpenDay={(date) => {
          selectDate(date);
          setOverviewOpen(false);
        }}
      />

      {/* Та же стеклянная кнопка «Что нужно сделать?», что и в виджете «Мой план». Не показываем под открытым диалогом. */}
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
