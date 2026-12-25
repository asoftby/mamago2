"use client";

import * as React from "react";
import { PlanWhenView } from "@/components/activity/PlanWhenView";
import { IdeaCollectionStep } from "@/components/activity/IdeaCollectionStep";
import { BirthdayScenarioSaveStep } from "@/features/birthday/components/BirthdayScenarioSaveStep";
import type { IdeaCollectionTarget, IdeaCollectionSelection } from "@/features/save/persistIdeaCollectionSelection";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/lib/toast";
import { useFamilySharedPlan } from "@/features/my-plan/hooks/useFamilySharedPlan";
import { useFamilyPersona } from "@/contexts/FamilyPersonaContext";
import {
  addDaysLocal,
  getLocalDateKey,
} from "@/lib/date/localDateKey";
import {
  type ActivityTicketSource,
} from "@/components/activity/ActivityTicketCard";
import { C } from "@/components/save-flow/tokens";

// ─── Types ────────────────────────────────────────────────────────────────────
export type SaveScenario =
  | {
      kind: "quickdate";
      title: string;
      eventPlanDateISO?: string;
      eventPlanDateEndISO?: string;
      eventPlanDateOptions?: string[];
      /**
       * Session slots per date: { "YYYY-MM-DD": [{ id, time: "HH:mm" }, ...] }
       * Used to render time chips. Session counts are derived from this.
       */
      eventPlanSessionsByDate?: Record<string, Array<{ id: string; time: string; title?: string }>>;
      /**
       * Entity has no date semantics (e.g. Article) — render idea-only UI,
       * no calendar/date-slider/"or without date" ever, regardless of any
       * legacy inPlan/planDate state.
       */
      ideaOnly?: boolean;
      /**
       * Перенос уже добавленной записи («Мой план»): тот же выбор даты и сеанса,
       * но без «в идеи» и с кнопкой «Перенести».
       */
      moveMode?: boolean;
      /** Unified display data for the informational ticket above the date picker. */
      ticket?: ActivityTicketSource;
    };

export type SaveToPlanResult =
  | {
      action: "plan";
      dateISO: string;
      timeSlotId?: string | null;
      /** «12:30» выбранного сеанса — только для уведомления, на сервер не уходит. */
      time?: string;
      /** Family Core M4c: set only when the "Видно семье" switch was shown; absent = default (shared). */
      visibility?: "PRIVATE" | "FAMILY";
      /** Inherited discovery audience intent, independent of who may see this plan item. */
      selectedPersonaIds?: string[];
    }
  | ({ action: "ideas" } & IdeaCollectionSelection)
  | { action: "remove-idea" }
  | { action: "remove-plan"; planItemId: string }
  | { action: "cancel" };

export interface SaveToPlanModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  scenario: SaveScenario;
  onConfirm: (result: SaveToPlanResult) => void;
  isIdea?: boolean;
  inPlan?: boolean;
  planDate?: string | null;
  planStartsAt?: string | null;
  planItemId?: string | null;
  source?: string;
  collectionTarget?: IdeaCollectionTarget;
  birthdayOfferId?: string;
}

export interface SaveToPlanPickerBodyProps {
  scenario: SaveScenario;
  onCommit: (result: SaveToPlanResult) => void;
  isIdea?: boolean;
  inPlan?: boolean;
  planDate?: string | null;
  planStartsAt?: string | null;
  planItemId?: string | null;
  source?: string;
  collectionTarget?: IdeaCollectionTarget;
  birthdayOfferId?: string;
  /** Закрыть контейнер */
  onClose?: () => void;
  /**
   * Показать переключатель «Видно семье» (только если семья делит план). Включать ТОЛЬКО там,
   * где `result.visibility` реально передаётся на сервер, иначе выбор будет молча проигнорирован.
   */
  showVisibilityToggle?: boolean;
  /** Internal: prevent the family-plan switch from appearing on the collections slide. */
  onCollectionStepChange?: (active: boolean) => void;
}

/** Inherit the global discovery context; an empty selection is a valid free search.
 * These IDs describe search intent, not confirmed attendance or plan visibility.
 */
export function withInheritedSaveSearchContext(
  result: SaveToPlanResult,
  family: {
    loading: boolean;
    selectedPersonaIds: readonly string[];
    personas: readonly { id: string }[];
  } | null | undefined,
  visibility?: "PRIVATE" | "FAMILY",
): SaveToPlanResult {
  if (result.action !== "plan") return result;
  // «Кто идёт?», отмеченное в окне, важнее общего выбора.
  const selectedPersonaIds = family && !family.loading
    ? (result.selectedPersonaIds ?? family.selectedPersonaIds).filter((id) => family.personas.some((p) => p.id === id))
    : [];
  return { ...result, ...(visibility ? { visibility } : {}), selectedPersonaIds };
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function normalizePlanDateISO(value?: string | null): string | null {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return getLocalDateKey(parsed);
}

function buildDateRangeKeys(s?: string | null, e?: string | null): string[] {
  const start = normalizePlanDateISO(s);
  const end = normalizePlanDateISO(e);
  if (!start) return [];
  // An absent end date means a single-day event, not an unrestricted calendar.
  if (!end) return [start];
  if (end < start) return [];
  const keys: string[] = [];
  let cursor = start;
  while (cursor <= end) {
    keys.push(cursor);
    cursor = addDaysLocal(cursor, 1);
  }
  return keys;
}

function toastIdea() {
  toast.success("Сохранено в идеи", {
    description: "Вы сможете вернуться к этому позже",
    action: { label: "Смотреть идеи", onClick: () => { window.location.href = "/me/ideas"; } },
    duration: 4000,
  });
}
function toastRemovedIdea() { toast("Убрано из идей", { duration: 2500 }); }

// ─── SaveToPlanPickerBody ─────────────────────────────────────────────────────
/** Wraps the picker with the optional "Видно семье" switch (new items only). */
export function SaveToPlanPickerBody(props: SaveToPlanPickerBodyProps) {
  const { showVisibilityToggle = false, onCommit, inPlan = false, planDate = null } = props;
  const family = useFamilyPersona();
  const sharedPlan = useFamilySharedPlan(showVisibilityToggle);
  const [visibleToFamily, setVisibleToFamily] = React.useState(true);
  const [collectionStep, setCollectionStep] = React.useState(false);
  // The switch applies to NEW plan items; an item already in the plan keeps its audience.
  const toggleActive = sharedPlan && !(inPlan && planDate);
  return (
    <>
      <PickerBodyInner
        {...props}
        onCollectionStepChange={setCollectionStep}
        onCommit={(result) => onCommit(withInheritedSaveSearchContext(
          result,
          family,
          toggleActive ? (visibleToFamily ? "FAMILY" : "PRIVATE") : undefined,
        ))}
      />
      {toggleActive && !collectionStep && (
        <label
          className="flex items-center justify-between gap-3 px-6 pb-5 pt-1 text-[14px]"
          style={{ color: C.ink2 }}
        >
          <span>
            Видно семье
            {!visibleToFamily && (
              <span className="block text-[12px]" style={{ color: C.ink3 }}>
                Увидите только вы
              </span>
            )}
          </span>
          <input
            type="checkbox"
            role="switch"
            aria-checked={visibleToFamily}
            checked={visibleToFamily}
            onChange={(e) => setVisibleToFamily(e.target.checked)}
            className="h-5 w-9 cursor-pointer"
          />
        </label>
      )}
    </>
  );
}

function PickerBodyInner({
  scenario, onCommit, isIdea = false, inPlan = false,
  planDate = null, planItemId = null,
  onClose, collectionTarget, birthdayOfferId, onCollectionStepChange,
}: SaveToPlanPickerBodyProps) {
  const [view, setView] = React.useState<"main" | "collections" | "birthday">("main");
  React.useEffect(() => { onCollectionStepChange?.(view === "collections" || view === "birthday"); }, [view, onCollectionStepChange]);
  const [collectionLink, setCollectionLink] = React.useState<{ title: string; href: string } | null>(null);

  // A saved publication may belong to several collections. Link directly only
  // when membership is unambiguous; otherwise retain the collection picker.
  React.useEffect(() => {
    setCollectionLink(null);
    if (!isIdea || !collectionTarget) return;
    const targetEntries = Object.entries(collectionTarget).filter(([, value]) => typeof value === "string" && value.length > 0);
    if (!targetEntries.length) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const [membershipsResponse, collectionsResponse] = await Promise.all([
          fetch("/api/save/idea/collections?" + new URLSearchParams(targetEntries as [string, string][]), { cache: "no-store", signal: controller.signal }),
          fetch("/api/collections", { cache: "no-store", signal: controller.signal }),
        ]);
        if (!membershipsResponse.ok || !collectionsResponse.ok) return;
        const membership = await membershipsResponse.json() as { collectionIds?: string[] };
        const list = await collectionsResponse.json() as { collections?: Array<{ id: string; title: string }> };
        if (controller.signal.aborted || membership.collectionIds?.length !== 1) return;
        const match = list.collections?.find((c) => c.id === membership.collectionIds?.[0]);
        if (match) setCollectionLink({ title: match.title, href: `/me/ideas/collections/${encodeURIComponent(match.id)}` });
      } catch {
        // Keep the picker functional if membership lookup fails.
      }
    })();
    return () => controller.abort();
  }, [isIdea, collectionTarget?.activityId, collectionTarget?.offerId,
    collectionTarget?.routeId, collectionTarget?.placeId, collectionTarget?.articleId]);

  const todayISO = getLocalDateKey();
  const isQuickdate = scenario.kind === "quickdate";
  const isIdeaOnly = isQuickdate && scenario.ideaOnly === true;

  const eventPlanDateOptions = React.useMemo(() => {
    if (scenario.kind !== "quickdate") return [];
    if ((scenario.eventPlanDateOptions?.length ?? 0) > 0) return scenario.eventPlanDateOptions ?? [];
    return buildDateRangeKeys(scenario.eventPlanDateISO, scenario.eventPlanDateEndISO);
  }, [scenario]);

  const normalizedOptions = React.useMemo(() => {
    const unique = new Set(eventPlanDateOptions.map((d) => normalizePlanDateISO(d)).filter(Boolean));
    return Array.from(unique).sort() as string[];
  }, [eventPlanDateOptions]);
  const sessionsByDate = React.useMemo(() => {
    if (scenario.kind !== "quickdate") return undefined;
    return scenario.eventPlanSessionsByDate;
  }, [scenario]);

  const upcomingOptions = normalizedOptions.filter((d) => d >= todayISO);

  if (view === "birthday" && birthdayOfferId) {
    return <BirthdayScenarioSaveStep offerId={birthdayOfferId} title={scenario.title}
      ticket={scenario.kind === "quickdate" ? scenario.ticket : undefined}
      onBack={() => setView("main")} onClose={() => onClose?.()} />;
  }

  if (view === "collections") {
    return (
      <div className="animate-in slide-in-from-right duration-300">
      <IdeaCollectionStep
        title={scenario.title}
        ticket={scenario.kind === "quickdate" ? scenario.ticket : undefined}
        isIdea={isIdea}
        target={collectionTarget}
        onBack={() => setView("main")}
        onApply={(selection) => onCommit({ action: "ideas", ...selection })}
      />
      </div>
    );
  }

  // Idea-only entity (e.g. Article): never render calendar/date-slider UI,
  // regardless of any legacy inPlan/planDate state.
  if (isIdeaOnly) {
    return (
      <IdeaCollectionStep
        title={scenario.title}
        ticket={scenario.ticket}
        isIdea={isIdea}
        target={collectionTarget}
        onRemove={() => onCommit({ action: "remove-idea" })}
        onApply={(selection) => onCommit({ action: "ideas", ...selection })}
      />
    );
  }

  // For quickdate — always use the date slider UI.
  // If no event dates available, fall back to today + next 6 days.
  const isPastEvent = isQuickdate && Boolean(scenario.eventPlanDateEndISO || scenario.eventPlanDateISO) &&
    (scenario.eventPlanDateEndISO ?? scenario.eventPlanDateISO ?? "") < todayISO;
  const sliderOptions = upcomingOptions.length > 0
    ? upcomingOptions
    : isPastEvent ? [] : Array.from({ length: 7 }, (_, i) => addDaysLocal(todayISO, i));

  return (
    <PlanWhenView
      options={sliderOptions}
      initialDateISO={normalizePlanDateISO(planDate)}
      collectionLink={collectionLink}
      title={scenario.title}
      ticket={scenario.ticket}
      sessionsByDate={sessionsByDate}
      moveMode={scenario.moveMode}
      onConfirm={(iso, sessionId, attendeeIds, time) => onCommit({
        action: "plan", dateISO: iso, timeSlotId: sessionId, time,
        ...(attendeeIds ? { selectedPersonaIds: attendeeIds } : {}),
      })}
      onIdea={collectionTarget ? () => setView("collections") : scenario.moveMode || isIdea ? undefined : () => setView("collections")}
      isIdea={isIdea}
      inPlan={inPlan}
      onBirthday={birthdayOfferId ? () => setView("birthday") : undefined}
      onRemoveIdea={isIdea ? () => onCommit({ action: "remove-idea" }) : undefined}
      onRemovePlan={inPlan && planItemId ? () => onCommit({ action: "remove-plan", planItemId }) : undefined}
    />
  );
}

// ─── Modal wrappers ───────────────────────────────────────────────────────────
interface ModalContentProps extends SaveToPlanModalProps { onClose: () => void; }

function ModalContent(props: ModalContentProps) {
  const { onConfirm, onClose, scenario, isIdea, inPlan, planDate, planStartsAt, planItemId, source, collectionTarget, birthdayOfferId } = props;
  return (
    <>
      <style>{`
        .stp-opt:hover:not(:disabled) { background: #fff !important; border-color: #141210 !important; transform: translateX(2px); }
        .stp-opt:hover:not(:disabled) .stp-arr { transform: translateX(4px); color: #C24E22 !important; }
      `}</style>
      <div className="relative min-w-0 w-full max-w-full overflow-x-clip">
        <SaveToPlanPickerBody
          scenario={scenario}
          isIdea={isIdea}
          inPlan={inPlan}
          planDate={planDate}
          planStartsAt={planStartsAt}
          planItemId={planItemId}
          source={source}
          collectionTarget={collectionTarget}
          birthdayOfferId={birthdayOfferId}
          onCommit={(result) => {
            // О плане сообщает тот, кто сохраняет: только он знает, получилось ли.
            if (result.action === "ideas") toastIdea();
            else if (result.action === "remove-idea") toastRemovedIdea();
            onConfirm(result);
            onClose();
          }}
        />
      </div>
    </>
  );
}

export function SaveToPlanModal(props: SaveToPlanModalProps) {
  const { open, onOpenChange } = props;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined}
        className="max-h-[calc(100dvh-2rem)] min-w-0 gap-0 overflow-x-hidden overflow-y-auto bg-white p-0 sm:max-w-md sm:rounded-3xl">
        <DialogTitle className="sr-only">Добавить в план</DialogTitle>
        <ModalContent {...props} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}
