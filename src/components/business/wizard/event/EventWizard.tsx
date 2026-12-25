"use client";

import {
  useState,
  useEffect,
  useLayoutEffect,
  useCallback,
  useMemo,
  useRef,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import { ContentStatus, Activity } from "@prisma/client";
import { toast } from "@/lib/toast";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  FormWizardShell,
  FormWizardHeader,
  FormPrimaryContentCard,
  FormStickyActionBar,
  formWizardPhaseFromFlags,
} from "@/components/form-shell";
import { MobileEventWizardProgress } from "./MobileEventWizardProgress";
import { Button } from "@/components/ui/button";
import { getBusinessFormActionLabels, businessFormCopy } from "../businessFormLabels";
import { canPublishContentDirectly } from "@/lib/auth/businessContentAccess";
import { canFreelyNavigateWizard } from "../shared/canFreelyNavigateWizard";
import { evaluateEventStepNavigation, formatEventStepNavigationIssues } from "./navigation";
import { getEventBookingCapacityIssues } from "./eventBookingCapacityValidation";
import { useWizardSession } from "@/hooks/useWizardSession";
import { useHydrated } from "@/hooks/use-hydrated";

import type { EventFormData, EventWizardMode } from "./types";
import type { EventBookingQuotaInfo } from "@/server/services/booking/eventBookingQuota.service";
import { getDefaultFormData } from "./defaults";
import {
  mapEventToFormData,
  type ActivityWithRelations,
  buildEventPayload,
} from "./mappers";
import {
  validateStep,
  validateForSubmit,
  validateForDraft,
  type EventValidationContext,
} from "./validation";
import {
  EVENT_WIZARD_STEPS,
  getStepLabel,
  TOTAL_EVENT_WIZARD_STEPS,
} from "./eventWizardSteps.config";
import { useEventEditorDraft } from "./useEventEditorDraft";

import { Step9Review } from "./steps/Step9Review";
import { EventBookingRecipientNotice } from "./EventBookingRecipientNotice";
import { needsEventBookingRecipient, type EventBookingRecipientState } from "@/lib/event/eventBookingRecipient";
import {
  Step4DateTime,
  type ScheduleSourceState,
} from "./steps/Step4DateTime";
import {
  publicActivityPath,
  toAbsolutePublicUrl,
} from "@/lib/business/eventPublicLink";
import type { Role } from "@prisma/client";
import {
  defaultEditorNav,
  editorEventEditHref,
  type ContentEditorNav,
  type ContentEditorSurface,
} from "@/lib/content-editor/types";
import {
  clearEventEditorReturnStep,
  readEventEditorReturnStep,
} from "@/lib/business/eventEditorReturnStep";
import { parseEventEditorStepQuery } from "@/lib/business/eventEditorStepQuery";
import { navigateToCompatibleHref } from "@/lib/routing/clientNavigation";
import type { EventStep1Taxonomies } from "./steps/step1Taxonomies";
import { useAiEnrichment } from "./useAiEnrichment";
import { isOrganizerEmpty, loadOrganizerFromBusiness, pickOrganizerPrefill } from "./organizerPrefill";
import { applyAiEnrichmentToDraft } from "@/lib/event/applyAiEnrichment";
import { createClientSavePerf } from "@/lib/perf/clientSavePerf";
import { stableJsonStringify } from "@/lib/json/stableJsonStringify";
import { resolveDraftTitle } from "@/lib/content-editor/resolveDraftTitle";
import { FaqStep } from "../shared/FaqStep";
import { ContentSuccessModal } from "@/components/shared/ContentSuccessModal";
import { resolveContentSuccessState } from "@/lib/content-success/resolver";
import type { ContentSuccessPayload, ResolvedContentSuccessState } from "@/lib/content-success/types";

type AiSuggestedFields = {
  participationFormat: boolean;
  atmosphere: boolean;
  interests: boolean;
  mainCategory: boolean;
};

const EMPTY_SCHEDULE_SOURCE_STATE: ScheduleSourceState = Object.freeze({
  readOnly: false,
  itemCount: 0,
});

interface EventWizardProps {
  mode: EventWizardMode;
  event?: Activity; // Event entity for edit mode
  userId: string;
  userRole?: Role;
  business?: {
    id: string;
    name: string;
    description?: string;
    phone?: string;
    website?: string;
    logoUrl?: string;
  };
  onComplete?: (eventId: string) => void;
  editorSurface?: ContentEditorSurface;
  contentEditorNav?: Partial<ContentEditorNav>;
  returnTo?: string;
  /** Серверный `?step=` — чтобы не было гонки с URL-sync (state=1 затирал ?step=N). */
  initialEditStep?: number;
  initialStep1Taxonomies?: EventStep1Taxonomies;
  /** ImportedRecord id — enables AI enrichment button on Step 1 */
  importedRecordId?: string | null;
  /** Pre-fetched AI enrichment (from server) — cached, no auto-fetch */
  initialAiEnrichment?: import("@/lib/ai/enrichEvent").EnrichmentResult | null;
  ctaStepEnabled?: boolean;
  eventBookingQuota?: EventBookingQuotaInfo | null;
  /** Server-derived source-owned schedule state for first render/review-step validation. */
  initialScheduleSourceState?: ScheduleSourceState;
}

const LOCAL_STORAGE_KEY = "event-wizard-draft";
const CURRENT_STEP_STORAGE_KEY = "event-wizard-current-step";
const TOTAL_STEPS = TOTAL_EVENT_WIZARD_STEPS;
const DEBUG_EDITOR = process.env.NODE_ENV !== "production";

const EVENT_SUBMITTED_OR_LIVE_STATUSES: ReadonlySet<ContentStatus> = new Set([
  ContentStatus.PUBLISHED,
  ContentStatus.PENDING,
  ContentStatus.PENDING_UPDATE,
  ContentStatus.SCHEDULED,
]);

function eventFormBaselineJson(mode: EventWizardMode, event?: Activity): string {
  if (mode === "edit" && event) {
    return JSON.stringify(mapEventToFormData(event as unknown as ActivityWithRelations));
  }
  return JSON.stringify(getDefaultFormData());
}

function cloneEventFormData(data: EventFormData): EventFormData {
  return JSON.parse(JSON.stringify(data)) as EventFormData;
}

function buildDraftPersistPayload(
  current: EventFormData,
  mode: EventWizardMode,
  baseline: EventFormData,
) {
  const payload = buildEventPayload(current);
  if (mode !== "edit") {
    return payload;
  }

  const baselinePayload = buildEventPayload(baseline);
  const nextPayload: Record<string, unknown> = { ...payload };

  if (payload.title === baselinePayload.title) {
    delete nextPayload.title;
  }
  if (payload.description === baselinePayload.description) {
    delete nextPayload.description;
  }
  if (payload.format === baselinePayload.format) {
    delete nextPayload.format;
  }
  if (stableJsonStringify(payload.ageTags) === stableJsonStringify(baselinePayload.ageTags)) {
    delete nextPayload.ageTags;
  }
  if (payload.scheduleMode === baselinePayload.scheduleMode) {
    delete nextPayload.scheduleMode;
  }
  if (payload.eventCategoryId === baselinePayload.eventCategoryId) {
    delete nextPayload.eventCategoryId;
  }
  if (
    stableJsonStringify(payload.programCategoryIds) ===
    stableJsonStringify(baselinePayload.programCategoryIds)
  ) {
    delete nextPayload.programCategoryIds;
  }
  if (
    stableJsonStringify(payload.scheduleJson) === stableJsonStringify(baselinePayload.scheduleJson)
  ) {
    delete nextPayload.scheduleJson;
  }
  if (
    stableJsonStringify(payload.organizerInput) ===
    stableJsonStringify(baselinePayload.organizerInput)
  ) {
    delete nextPayload.organizerInput;
  }
  if (payload.priceFrom === baselinePayload.priceFrom) {
    delete nextPayload.priceFrom;
  }
  if (payload.priceTo === baselinePayload.priceTo) {
    delete nextPayload.priceTo;
  }
  if (payload.priceText === baselinePayload.priceText) {
    delete nextPayload.priceText;
  }
  if (payload.currency === baselinePayload.currency) {
    delete nextPayload.currency;
  }

  if (stableJsonStringify(payload.venue) === stableJsonStringify(baselinePayload.venue)) {
    delete nextPayload.venue;
  }
  if (stableJsonStringify(payload.occasionIds) === stableJsonStringify(baselinePayload.occasionIds)) {
    delete nextPayload.occasionIds;
  }
  if (stableJsonStringify(payload.galleryMediaIds) === stableJsonStringify(baselinePayload.galleryMediaIds)) {
    delete nextPayload.galleryMediaIds;
  }
  if (payload.coverImageId === baselinePayload.coverImageId) {
    delete nextPayload.coverImageId;
  }

  return nextPayload;
}

function debugEditorLog(message: string, payload?: Record<string, unknown>) {
  if (!DEBUG_EDITOR) return;
  if (payload) {
    console.debug(`[EventEditor] ${message}`, payload);
    return;
  }
  console.debug(`[EventEditor] ${message}`);
}

function eventSlugFromSubmitBody(body: unknown): string | null {
  if (!body || typeof body !== "object") return null;
  const ev = (body as { event?: { slug?: unknown } }).event;
  const s = ev?.slug;
  return typeof s === "string" && s.trim().length > 0 ? s.trim() : null;
}

function eventPublicPathFromSubmitBody(body: unknown): string | null {
  if (!body || typeof body !== "object") return null;
  const ev = (body as { event?: { publicPath?: unknown } }).event;
  return typeof ev?.publicPath === "string" && ev.publicPath.trim().length > 0
    ? ev.publicPath.trim()
    : null;
}

function apiErrorMessage(body: unknown, fallback: string): string {
  if (!body || typeof body !== "object") return fallback;
  const b = body as { error?: unknown; errors?: unknown };
  if (Array.isArray(b.errors) && b.errors.length > 0) {
    const lines = b.errors.filter((e): e is string => typeof e === "string");
    if (lines.length > 0) return lines.join("\n");
  }
  if (typeof b.error === "string" && b.error.length > 0) return b.error;
  return fallback;
}

/** Submit API returns PENDING for business authors; show success modal instead of toast + redirect. */
function isModerationPendingSuccess(userRole: Role | undefined, submitBody: unknown): boolean {
  if (canPublishContentDirectly(userRole)) return false;
  if (!submitBody || typeof submitBody !== "object") return false;
  const ev = (submitBody as { event?: { status?: unknown } }).event;
  return ev?.status === "PENDING";
}

function isPublishedSuccess(submitBody: unknown): boolean {
  if (!submitBody || typeof submitBody !== "object") return false;
  const ev = (submitBody as { event?: { status?: unknown } }).event;
  return ev?.status === "PUBLISHED";
}

function EventWizardInner({
  mode,
  event,
  userId,
  userRole,
  business,
  onComplete,
  editorSurface,
  contentEditorNav,
  returnTo,
  initialEditStep,
  initialStep1Taxonomies,
  importedRecordId,
  initialAiEnrichment,
  ctaStepEnabled,
  eventBookingQuota,
  initialScheduleSourceState = EMPTY_SCHEDULE_SOURCE_STATE,
}: EventWizardProps) {
  const router = useRouter();
  const hydrated = useHydrated();
  const freeStepNavigation = canFreelyNavigateWizard(userRole);
  const pathname = usePathname();
  const surface: ContentEditorSurface = editorSurface ?? "business";
  const nav: ContentEditorNav = {
    ...defaultEditorNav(surface, "event"),
    ...contentEditorNav,
  };
  const afterSubmitDestination = returnTo ?? nav.afterSubmitListPath;
  const [successModalOpen, setSuccessModalOpen] = useState(false);
  const [successState, setSuccessState] = useState<ResolvedContentSuccessState | null>(null);
  const [isLoadingGenres, setIsLoadingGenres] = useState(false);
  const [submitStatus, setSubmitStatus] = useState<
    "idle" | "validating" | "submitting" | "success" | "error"
  >("idle");
  const [nextAttemptedStep, setNextAttemptedStep] = useState<number | null>(null);
  const lastContinueAtRef = useRef<number | null>(null);
  const [currentStep, setCurrentStep] = useState(() => {
    if (
      mode === "edit" &&
      typeof initialEditStep === "number" &&
      initialEditStep >= 1 &&
      initialEditStep <= TOTAL_STEPS
    ) {
      return initialEditStep;
    }
    return 1;
  });
  const [eventId, setEventId] = useState<string | null>(
    mode === "edit" && event ? event.id : null
  );
  // Track actual visited steps. Jumping to review must not mark skipped steps visited.
  const [visitedSteps, setVisitedSteps] = useState<Set<number>>(() =>
    new Set(mode === "edit" ? Array.from({ length: TOTAL_STEPS }, (_, i) => i + 1) : [1])
  );
  useEffect(() => {
    setVisitedSteps((prev) =>
      prev.has(currentStep) ? prev : new Set([...prev, currentStep])
    );
  }, [currentStep]);
  const {
    draft: formData,
    patchDraft: patchFormData,
    clearPersistedDraft,
  } = useEventEditorDraft({
    mode,
    event,
    persistenceKey: eventId ?? event?.id ?? "new",
  });

  // Read only when the author is configuring native booking or reviewing it.
  // Key the result by the exact selection so a slow previous response is never shown.
  const bookingRecipientRelevant = needsEventBookingRecipient(formData) &&
    (currentStep === TOTAL_STEPS || EVENT_WIZARD_STEPS.find(step => step.id === currentStep)?.key === "pricing");
  const recipientParams = new URLSearchParams();
  if (eventId) recipientParams.set("eventId", eventId);
  if (formData.venueKind === "PLACE" && formData.placeId) recipientParams.set("placeId", formData.placeId);
  const recipientKey = recipientParams.toString();
  const [recipientResult, setRecipientResult] = useState<{ key: string; state: EventBookingRecipientState }>();
  const recipientState: EventBookingRecipientState = recipientResult?.key === recipientKey
    ? recipientResult.state : { status: "loading" };
  useEffect(() => {
    if (!bookingRecipientRelevant) return;
    const controller = new AbortController();
    fetch("/api/business/events/booking-recipient?" + recipientKey, { signal: controller.signal, cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw new Error("Recipient unavailable");
        const { recipient } = await response.json() as { recipient: import("@/lib/event/eventBookingRecipient").EventBookingRecipient | null };
        if (!controller.signal.aborted) setRecipientResult({ key: recipientKey, state: { status: "ready", recipient } });
      })
      .catch(() => {
        if (!controller.signal.aborted) setRecipientResult({ key: recipientKey, state: { status: "error" } });
      });
    return () => controller.abort();
  }, [bookingRecipientRelevant, recipientKey]);

  /** Новое создание: не восстанавливаем незавершённое заполнение из localStorage. */
  useEffect(() => {
    if (mode !== "create" || typeof window === "undefined") return;
    try {
      localStorage.removeItem(LOCAL_STORAGE_KEY);
      localStorage.removeItem(CURRENT_STEP_STORAGE_KEY);
    } catch {
      // ignore
    }
  }, [mode]);

  const [isSaving, setIsSaving] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [scheduleSourceState, setScheduleSourceState] = useState<ScheduleSourceState>(
    initialScheduleSourceState,
  );
  const initialScheduleSourceReadOnly = initialScheduleSourceState.readOnly;
  const initialScheduleSourceItemCount = initialScheduleSourceState.itemCount;
  const applyScheduleSourceState = useCallback((next: ScheduleSourceState) => {
    setScheduleSourceState((current) =>
      current.readOnly === next.readOnly && current.itemCount === next.itemCount
        ? current
        : next,
    );
  }, []);
  const handleScheduleSourceStateChange = useCallback(
    (state: ScheduleSourceState) => {
      applyScheduleSourceState(state);
    },
    [applyScheduleSourceState],
  );
  const validationContext = useMemo<EventValidationContext>(
    () => ({
      hasAuthoritativeSchedule:
        scheduleSourceState.readOnly && scheduleSourceState.itemCount > 0,
    }),
    [scheduleSourceState.itemCount, scheduleSourceState.readOnly],
  );
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  const baselineJsonRef = useRef(eventFormBaselineJson(mode, event));
  const baselineFormDataRef = useRef<EventFormData>(
    mode === "edit" && event
      ? mapEventToFormData(event as unknown as ActivityWithRelations)
      : getDefaultFormData(),
  );
  const formSnapshot = useMemo(() => JSON.stringify(formData), [formData]);
  const unpublishedFlow =
    mode === "create" ||
    (event != null && !EVENT_SUBMITTED_OR_LIVE_STATUSES.has(event.status));
  const isDirty = formSnapshot !== baselineJsonRef.current;
  const shouldInterceptLeave = unpublishedFlow && isDirty && !isSaving && !isSubmitting;
  useEffect(() => {
    if (!eventId) {
      applyScheduleSourceState(EMPTY_SCHEDULE_SOURCE_STATE);
      return;
    }

    let cancelled = false;
    applyScheduleSourceState({
      readOnly: initialScheduleSourceReadOnly,
      itemCount: initialScheduleSourceItemCount,
    });

    void (async () => {
      try {
        const response = await fetch(`/api/business/events/${eventId}/schedule-source`, {
          credentials: "include",
        });
        if (!response.ok) return;
        const payload = (await response.json()) as { items?: string[]; readOnly?: boolean };
        if (cancelled) return;

        const items = Array.isArray(payload.items) ? payload.items : [];
        applyScheduleSourceState({
          readOnly: payload.readOnly === true,
          itemCount: items.length,
        });
      } catch {
        // Keep the server-derived state. Step 5 will retry the same endpoint
        // when opened, but direct review-step validation must remain correct.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    eventId,
    initialScheduleSourceReadOnly,
    initialScheduleSourceItemCount,
    applyScheduleSourceState,
  ]);

  const [leaveDialogOpen, setLeaveDialogOpen] = useState(false);
  const [leaveDialogBusy, setLeaveDialogBusy] = useState(false);
  const pendingLeaveHrefRef = useRef<string | null>(null);
  const confirmingLeaveIntentRef = useRef(false);
  /** sessionStorage для шага — один раз на смену `eventId`, только если в URL нет `step`. */
  const sessionHydratedForEventRef = useRef<string | null>(null);

  // ── Organizer prefill (create, partner only) ─────────────────────────────
  // Партнёр вводит организатора один раз: в новом событии подставляем
  // организатора последнего события бизнеса (или организатора/профиль бизнеса).
  // Платформенные редакторы (без бизнеса) не получают автоподстановку.
  const organizerPrefillDoneRef = useRef(false);
  const latestFormDataRef = useRef(formData);
  useEffect(() => {
    latestFormDataRef.current = formData;
  }, [formData]);
  const partnerBusinessId = business?.id ?? null;
  useEffect(() => {
    if (mode !== "create" || !partnerBusinessId || organizerPrefillDoneRef.current) return;
    organizerPrefillDoneRef.current = true;
    loadOrganizerFromBusiness()
      .then((response) => {
        const prefill = pickOrganizerPrefill(response);
        const current = latestFormDataRef.current;
        if (!prefill || !isOrganizerEmpty(current)) return;
        const wasPristine = JSON.stringify(current) === baselineJsonRef.current;
        patchFormData(prefill.fields);
        if (wasPristine) {
          // Подстановка не делает форму «изменённой»: без лишнего диалога ухода.
          // baselineFormDataRef не трогаем, чтобы organizerInput ушёл в сохранение.
          baselineJsonRef.current = JSON.stringify({ ...current, ...prefill.fields });
        }
      })
      .catch((error) => {
        console.error("[EventWizard] organizer prefill failed:", error);
      });
  }, [mode, partnerBusinessId, patchFormData]);

  // ── AI enrichment ─────────────────────────────────────────────────────────
  const {
    enrichment: aiEnrichment,
    isLoading: isAiLoading,
    isDone: isAiDone,
    manualOverrides: aiManualOverrides,
    markManualOverride: markAiManualOverride,
    run: runAiEnrichment,
  } = useAiEnrichment({
    importedRecordId,
    activityId: eventId ?? event?.id ?? null,
    initialEnrichment: initialAiEnrichment,
  });
  const [aiAppliedFields, setAiAppliedFields] = useState<string[]>([]);
  const [aiSuggestedFields, setAiSuggestedFields] = useState<AiSuggestedFields>({
    participationFormat: false,
    atmosphere: false,
    interests: false,
    mainCategory: false,
  });

  const handleAiManualOverride = useCallback(
    (field: string) => {
      setAiSuggestedFields((prev) => {
        if (field === "format") {
          return { ...prev, participationFormat: false };
        }
        if (field === "eventFormats") {
          return { ...prev, atmosphere: false };
        }
        if (field === "interestIds") {
          return { ...prev, interests: false };
        }
        if (field === "categoryId") {
          return { ...prev, mainCategory: false };
        }
        return prev;
      });
      markAiManualOverride(field);
    },
    [markAiManualOverride],
  );

  // Apply enrichment when a new result arrives. Only untouched Step 1 fields are patched.
  const lastAppliedEnrichmentRef = useRef<typeof aiEnrichment>(null);
  useEffect(() => {
    if (!aiEnrichment) return;
    if (lastAppliedEnrichmentRef.current === aiEnrichment) return;

    lastAppliedEnrichmentRef.current = aiEnrichment;

    const { updates, appliedFields } = applyAiEnrichmentToDraft(formData, aiEnrichment, {
      manualOverrides: aiManualOverrides,
    });
    setAiAppliedFields(appliedFields);
    setAiSuggestedFields({
      participationFormat:
        "format" in updates && Boolean(aiEnrichment.participationFormat),
      atmosphere:
        "eventFormats" in updates &&
        (aiEnrichment.atmosphereSignals?.length ?? 0) > 0,
      interests:
        "interestIds" in updates &&
        (aiEnrichment.interestSignals?.length ?? 0) > 0,
      mainCategory:
        "categoryId" in updates && Boolean(aiEnrichment.mainCategory),
    });

    if (Object.keys(updates).length > 0) {
      patchFormData(updates);
    }

    if (appliedFields.length > 0) {
      toast.success(
        aiEnrichment.partial
          ? "Частично определено автоматически"
          : "Поля определены автоматически",
      );
      return;
    }

    if (isAiDone) {
      toast.message("AI не нашёл достаточно уверенных значений для применения");
    }
  }, [aiEnrichment, aiManualOverrides, formData, isAiDone, patchFormData]);

  useEffect(() => {
    debugEditorLog("wizard mounted", {
      mode,
      eventId: event?.id ?? null,
      pathname,
      initialEditStep: initialEditStep ?? null,
    });
    return () => {
      debugEditorLog("wizard unmounted", {
        mode,
        eventId: event?.id ?? null,
        pathname,
      });
    };
  }, [event?.id, initialEditStep, mode, pathname]);

  useEffect(() => {
    if (!DEBUG_EDITOR || typeof window === "undefined") return;

    const handleSubmitCapture = (submitEvent: Event) => {
      const form = submitEvent.target as HTMLFormElement | null;
      debugEditorLog("native submit captured", {
        defaultPrevented: submitEvent.defaultPrevented,
        action: form?.action ?? null,
        method: form?.method ?? null,
        id: form?.id ?? null,
      });
    };

    window.addEventListener("submit", handleSubmitCapture, true);
    return () => window.removeEventListener("submit", handleSubmitCapture, true);
  }, []);

  /**
   * state ← URL / session. На клиенте сначала читаем `window.location`: после клика по Link
   * `useSearchParams` иногда отстаёт от фактического URL.
   */
  useLayoutEffect(() => {
    if (mode !== "edit" || !eventId) return;
    const raw =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search).get("step")
        : null;
    const q = raw ?? "";
    const parsed = parseEventEditorStepQuery(q || null);
    if (parsed != null) {
      debugEditorLog("step restored from url", { parsed, eventId });
      setCurrentStep(parsed);
      clearEventEditorReturnStep();
      return;
    }
    if (sessionHydratedForEventRef.current !== eventId) {
      sessionHydratedForEventRef.current = eventId;
      const fromStore = readEventEditorReturnStep(eventId);
      if (fromStore != null && fromStore >= 1 && fromStore <= TOTAL_STEPS) {
        debugEditorLog("step restored from session", { fromStore, eventId });
        setCurrentStep(fromStore);
      }
    }
  }, [mode, eventId]);

  useEffect(() => {
    if (mode !== "edit" || typeof window === "undefined") return;

    const handlePopState = () => {
      const raw = new URLSearchParams(window.location.search).get("step");
      const parsed = parseEventEditorStepQuery(raw);
      if (parsed != null) {
        debugEditorLog("step updated from popstate", { parsed });
        setCurrentStep(parsed);
      }
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [mode]);

  /**
   * state → URL. Зависимости без `searchParams`: берём актуальные query из `window`,
   * иначе replace порождает новый searchParams → лишние проходы эффекта.
   */
  useEffect(() => {
    if (mode !== "edit" || !eventId) return;
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("step") === String(currentStep)) return;
    params.set("step", String(currentStep));
    const nextSearch = params.toString();
    const nextHref = nextSearch.length > 0 ? `${pathname}?${nextSearch}` : pathname;
    debugEditorLog("replaceState step sync", { currentStep, nextHref });
    window.history.replaceState(window.history.state, "", nextHref);
  }, [currentStep, mode, eventId, pathname]);

  // Wizard session for temp media (без записи в БД до явного сохранения)
  const { wizardSessionId, clearSession } = useWizardSession({
    userId,
    wizardType: "event",
    entityId: mode === "edit" ? event?.id : undefined,
  });

  useEffect(() => {
    if (mode !== "create") return;
    return () => {
      if (!eventId) {
        void clearSession();
      }
    };
  }, [mode, eventId, clearSession]);

  /** Закрытие вкладки / обновление при несохранённых правках черновика */
  useEffect(() => {
    if (!shouldInterceptLeave || typeof window === "undefined") return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [shouldInterceptLeave]);

  /** Переход по ссылке (в т. ч. «Назад» в шапке редактора) — перехват при несохранённом черновике */
  useEffect(() => {
    if (!shouldInterceptLeave) return;
    const onClickCapture = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0) return;
      const el = e.target as HTMLElement | null;
      const a = el?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a?.href) return;
      if (a.target === "_blank" || a.download) return;
      try {
        const u = new URL(a.href, window.location.href);
        if (u.origin !== window.location.origin) return;
        const targetFull = `${u.pathname}${u.search}${u.hash}`;
        const currentFull = `${window.location.pathname}${window.location.search}${window.location.hash}`;
        if (targetFull === currentFull) return;
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        pendingLeaveHrefRef.current = targetFull;
        setLeaveDialogOpen(true);
      } catch {
        /* ignore */
      }
    };
    document.addEventListener("click", onClickCapture, true);
    return () => document.removeEventListener("click", onClickCapture, true);
  }, [shouldInterceptLeave]);

  // Update form data
  const handleChange = useCallback(
    (
      updates:
        | Partial<EventFormData>
        | ((prev: EventFormData) => Partial<EventFormData>),
    ) => {
      patchFormData(updates);
    },
    [patchFormData],
  );

  const persistEventDraftCore = useCallback(async (): Promise<
    | { ok: true; persistedId: string | null; publicPath: string | null }
    | { ok: false; reason: "validation" | "api"; message: string }
  > => {
    const draftCheck = validateForDraft(formData);
    if (!draftCheck.isValid) {
      return {
        ok: false,
        reason: "validation",
        message: draftCheck.errors[0] ?? "Заполните обязательные поля",
      };
    }

    // Drafts may remain incomplete. An already active event cannot silently
    // lose its booking action when a changed slot has no capacity.
    if (event && EVENT_SUBMITTED_OR_LIVE_STATUSES.has(event.status)) {
      const capacityIssues = getEventBookingCapacityIssues(formData);
      if (capacityIssues.length > 0) {
        return {
          ok: false,
          reason: "validation",
          message: capacityIssues[0],
        };
      }
    }

    const payload = buildDraftPersistPayload(formData, mode, baselineFormDataRef.current);
    const tid = eventId ?? (mode === "edit" && event ? event.id : null);

    if (tid) {
      const perf = createClientSavePerf("save-event:client", {
        endpoint: `/api/business/events/${tid}`,
        payload,
      });
      const response = await fetch(`/api/business/events/${tid}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      perf.log({ status: response.status, mode: "save-draft" });
      if (!response.ok) {
        const errorBody = await response.json();
        return {
          ok: false,
          reason: "api",
          message: apiErrorMessage(errorBody, "Не удалось сохранить"),
        };
      }
      const saved = await response.json();
      return {
        ok: true,
        persistedId: tid,
        publicPath: eventPublicPathFromSubmitBody(saved),
      };
    }

    const perf = createClientSavePerf("save-event:client", {
      endpoint: "/api/business/events",
      payload,
    });
    const response = await fetch("/api/business/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    perf.log({ status: response.status, mode: "create-draft" });
    if (!response.ok) {
      const errorBody = await response.json();
      return {
        ok: false,
        reason: "api",
        message: apiErrorMessage(errorBody, "Не удалось создать черновик"),
      };
    }
    const data = (await response.json()) as {
      success?: boolean;
      event?: { id: string; publicPath?: string | null };
    };
    return {
      ok: true,
      persistedId: data.event?.id ?? null,
      publicPath: eventPublicPathFromSubmitBody(data),
    };
  }, [event, eventId, formData, mode]);

  const finalizePendingNavigateAway = useCallback(() => {
    const dest = pendingLeaveHrefRef.current;
    pendingLeaveHrefRef.current = null;
    if (!dest) return;
    confirmingLeaveIntentRef.current = true;
    setLeaveDialogOpen(false);
    navigateToCompatibleHref(router, dest);
    queueMicrotask(() => {
      confirmingLeaveIntentRef.current = false;
    });
  }, [router]);

  const onLeaveDialogOpenChange = useCallback((open: boolean) => {
    setLeaveDialogOpen(open);
    if (!open && !confirmingLeaveIntentRef.current) {
      pendingLeaveHrefRef.current = null;
    }
  }, []);

  const requestNavigateAway = useCallback(
    (href: string) => {
      if (!shouldInterceptLeave) {
        navigateToCompatibleHref(router, href);
        return;
      }
      pendingLeaveHrefRef.current = href;
      setLeaveDialogOpen(true);
    },
    [router, shouldInterceptLeave],
  );

  const showSuccessModal = useCallback(
    (payload: Omit<ContentSuccessPayload, "surface" | "returnTo">) => {
      const next = resolveContentSuccessState({
        ...payload,
        surface,
        returnTo,
        role: userRole,
      });
      if (!next) return;
      setSuccessState(next);
      setSuccessModalOpen(true);
    },
    [returnTo, surface, userRole],
  );

  const handleLeaveDiscard = useCallback(() => {
    clearPersistedDraft();
    if (mode === "create" && typeof window !== "undefined") {
      try {
        localStorage.removeItem(LOCAL_STORAGE_KEY);
        localStorage.removeItem(CURRENT_STEP_STORAGE_KEY);
      } catch {
        /* ignore */
      }
    }
    finalizePendingNavigateAway();
  }, [clearPersistedDraft, finalizePendingNavigateAway, mode]);

  const handleLeaveSaveDraft = useCallback(async () => {
    setLeaveDialogBusy(true);
    try {
      const hadEventId = Boolean(eventId);
      const result = await persistEventDraftCore();
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      if (result.persistedId && !hadEventId) {
        setEventId(result.persistedId);
      }
      baselineJsonRef.current = JSON.stringify(formData);
      baselineFormDataRef.current = cloneEventFormData(formData);
      setLastSaved(new Date());
      if (mode === "create" && typeof window !== "undefined") {
        localStorage.removeItem(LOCAL_STORAGE_KEY);
        localStorage.removeItem(CURRENT_STEP_STORAGE_KEY);
        clearPersistedDraft();
      }
      toast.success(hadEventId ? "Изменения сохранены" : "Черновик сохранён");
      finalizePendingNavigateAway();
    } catch (error: unknown) {
      console.error("Leave save draft error:", error);
      toast.error(error instanceof Error ? error.message : "Ошибка сохранения");
    } finally {
      setLeaveDialogBusy(false);
    }
  }, [
    clearPersistedDraft,
    eventId,
    finalizePendingNavigateAway,
    formData,
    mode,
    persistEventDraftCore,
  ]);

  // Navigation: Continue stays clickable so incomplete steps can explain WHY
  // they are blocked; staff navigation does not depend on completion.
  const handleNext = () => {
    if (currentStep >= TOTAL_STEPS) return;
    const now = performance.now();
    if (lastContinueAtRef.current !== null && now - lastContinueAtRef.current < 350) return;

    const result = evaluateEventStepNavigation({
      role: userRole,
      step: currentStep,
      data: formData,
      context: validationContext,
      isLoadingGenres,
    });
    if (!result.canContinue) {
      setNextAttemptedStep(currentStep);
      return;
    }

    lastContinueAtRef.current = now;
    setNextAttemptedStep(null);
    setCurrentStep(Math.min(currentStep + 1, TOTAL_STEPS));
  };

  const handlePrev = () => {
    // On first step, go back to where user came from
    if (currentStep === 1) {
      requestNavigateAway(afterSubmitDestination);
      return;
    }

    if (currentStep > 1) {
      setCurrentStep(prev => prev - 1);
    }
  };

  const handleGoToStep = (step: number) => {
    if (step < 1 || step > TOTAL_STEPS) return;

    if (freeStepNavigation || (mode === "edit" && event?.status === ContentStatus.PUBLISHED)) {
      setCurrentStep(step);
      return;
    }

    // Allow going back freely
    if (step <= currentStep) {
      setCurrentStep(step);
      return;
    }

    // Block if genres are loading
    if (isLoadingGenres) {
      toast.error("Дождитесь загрузки жанров");
      return;
    }

    // For any forward jump, ensure all intermediate steps are complete
    for (let s = currentStep; s < step; s += 1) {
      const validation = validateStep(s, formData, validationContext);
      if (!validation.isComplete) {
        toast.error("Заполните обязательные поля перед переходом дальше");
        return;
      }
    }

    setCurrentStep(step);
  };

  // Save as draft
  const handleSaveDraft = async () => {
    if (isSaving || isSubmitting) return;
    console.time("[EventWizard] save draft");
    debugEditorLog("save draft started", { mode, eventId, currentStep });
    setIsSaving(true);
    try {
      const hadEventId = Boolean(eventId);
      const result = await persistEventDraftCore();
      console.timeEnd("[EventWizard] save draft");

      if (!result.ok) {
        toast.error(result.message);
        return;
      }

      if (result.persistedId && !hadEventId) {
        // First save: transition from create to edit mode
        setEventId(result.persistedId);

        if (onComplete) {
          onComplete(result.persistedId);
        } else {
          // Update URL without full page reload
          const editHref = editorEventEditHref(result.persistedId);
          const url = new URL(editHref, window.location.origin);
          // Preserve current step in URL
          url.searchParams.set("step", String(currentStep));
          const nextHref = `${url.pathname}${url.search}`;

          debugEditorLog("router.replace after create draft (no reload)", {
            href: nextHref,
            currentStep,
          });

          // Use replace instead of push to avoid adding to history
          // This updates URL without triggering server-side render
          router.replace(nextHref, { scroll: false });
        }
      }

      baselineJsonRef.current = JSON.stringify(formData);
      baselineFormDataRef.current = cloneEventFormData(formData);
      setLastSaved(new Date());
      showSuccessModal({
        kind: "event",
        outcome: "draft_saved",
        id: result.persistedId ?? eventId ?? event?.id ?? "",
        isEdit: hadEventId,
      });

      if (mode === "create" && typeof window !== "undefined") {
        localStorage.removeItem(LOCAL_STORAGE_KEY);
        localStorage.removeItem(CURRENT_STEP_STORAGE_KEY);
        clearPersistedDraft();
      }
    } catch (error: unknown) {
      console.error("Save draft error:", error);
      console.timeEnd("[EventWizard] save draft");
      toast.error(error instanceof Error ? error.message : "Ошибка сохранения");
    } finally {
      setIsSaving(false);
    }
  };

  /** Опубликованное событие: финальный шаг — сохранить изменения, остаться в редакторе. */
  const handlePublishedReviewSave = async () => {
    if (isSubmitting) return;
    debugEditorLog("published review save started", { eventId, currentStep });
    setSubmitStatus("validating");
    const validation = validateForSubmit(formData, validationContext);
    if (!validation.isValid) {
      setSubmitStatus("error");
      toast.error(validation.errors.find((error) => error.includes("вместимость")) ?? "Заполните все обязательные поля");
      return;
    }

    console.time("[publish:event:client]");
    setSubmitStatus("submitting");
    setIsSubmitting(true);
    try {
      const payload = buildEventPayload(formData);
      const tid = eventId ?? (mode === "edit" && event ? event.id : null);
      if (!tid) {
        throw new Error("Не найден идентификатор события");
      }

      const patchPerf = createClientSavePerf("save-event:client", {
        endpoint: `/api/business/events/${tid}`,
        payload,
      });
      const patchResponse = await fetch(`/api/business/events/${tid}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      patchPerf.log({ status: patchResponse.status, mode: "pre-submit-save" });
      if (!patchResponse.ok) {
        const errorBody = await patchResponse.json();
        throw new Error(apiErrorMessage(errorBody, "Не удалось сохранить событие"));
      }

      const submitPerf = createClientSavePerf("publish-event:client", {
        endpoint: `/api/business/events/${tid}/submit`,
      });
      const submitResponse = await fetch(`/api/business/events/${tid}/submit`, {
        method: "POST",
      });
      submitPerf.log({ status: submitResponse.status, mode: "submit" });
      if (!submitResponse.ok) {
        const errorBody = await submitResponse.json();
        throw new Error(apiErrorMessage(errorBody, "Не удалось отправить на проверку"));
      }

      const submitBody = await submitResponse.json();

      // Mark as success BEFORE any cleanup or navigation
      setSubmitStatus("success");
      setLastSaved(new Date());

      const href = toAbsolutePublicUrl(
        eventPublicPathFromSubmitBody(submitBody) ??
          publicActivityPath(tid, formData.city, eventSlugFromSubmitBody(submitBody)),
      );

      baselineJsonRef.current = JSON.stringify(formData);
      baselineFormDataRef.current = cloneEventFormData(formData);
      showSuccessModal({
        kind: "event",
        outcome: canPublishContentDirectly(userRole)
          ? "changes_published"
          : "submitted",
        id: tid,
        isEdit: true,
        slug: eventSlugFromSubmitBody(submitBody),
        publicPath: href,
        cityField: formData.city,
      });

      // Clean up AFTER marking success
      if (mode === "create" && typeof window !== "undefined") {
        localStorage.removeItem(LOCAL_STORAGE_KEY);
        localStorage.removeItem(CURRENT_STEP_STORAGE_KEY);
        clearPersistedDraft();
      }
    } catch (error: unknown) {
      console.error("Published review save error:", error);
      setSubmitStatus("error");
      toast.error(error instanceof Error ? error.message : "Ошибка сохранения");
    } finally {
      console.timeEnd("[publish:event:client]");
      setIsSubmitting(false);
    }
  };

  // Submit for moderation
  const handleSubmit = async () => {
    if (isSubmitting) return;
    debugEditorLog("submit started", { mode, eventId, currentStep });

    // Validate before submit
    setSubmitStatus("validating");
    const validation = validateForSubmit(formData, validationContext);

    if (!validation.isValid) {
      setSubmitStatus("error");
      toast.error(validation.errors.find((error) => error.includes("вместимость")) ?? "Заполните все обязательные поля");
      console.error("Validation errors:", validation.errors);
      return;
    }

    console.time("[publish:event:client]");
    setSubmitStatus("submitting");
    setIsSubmitting(true);

    try {
      const payload = buildEventPayload(formData);
      const targetId = eventId ?? (mode === "edit" && event ? event.id : null);

      if (!targetId) {
        const createPerf = createClientSavePerf("save-event:client", {
          endpoint: "/api/business/events",
          payload,
        });
        const createResponse = await fetch("/api/business/events", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        createPerf.log({ status: createResponse.status, mode: "create-before-submit" });

        if (!createResponse.ok) {
          const errorBody = await createResponse.json();
          throw new Error(apiErrorMessage(errorBody, "Не удалось создать событие"));
        }

        const createData = await createResponse.json();
        const newId = createData.event.id;
        setEventId(newId);

        const submitPerf = createClientSavePerf("publish-event:client", {
          endpoint: `/api/business/events/${newId}/submit`,
        });
        const submitResponse = await fetch(`/api/business/events/${newId}/submit`, {
          method: "POST",
        });
        submitPerf.log({ status: submitResponse.status, mode: "submit" });

        if (!submitResponse.ok) {
          const errorBody = await submitResponse.json();
          throw new Error(apiErrorMessage(errorBody, "Не удалось отправить на модерацию"));
        }

        const submitBody = await submitResponse.json();

        // Mark as success BEFORE any cleanup or navigation
        setSubmitStatus("success");

        if (isModerationPendingSuccess(userRole, submitBody)) {
          // Clean up AFTER marking success
          if (mode === "create" && typeof window !== "undefined") {
            localStorage.removeItem(LOCAL_STORAGE_KEY);
            localStorage.removeItem(CURRENT_STEP_STORAGE_KEY);
            clearPersistedDraft();
          }
          showSuccessModal({
            kind: "event",
            outcome: "submitted",
            id: newId,
            cityField: formData.city,
            slug: eventSlugFromSubmitBody(submitBody),
          });
          return;
        }
        if (isPublishedSuccess(submitBody)) {
          // Clean up AFTER marking success
          if (mode === "create" && typeof window !== "undefined") {
            localStorage.removeItem(LOCAL_STORAGE_KEY);
            localStorage.removeItem(CURRENT_STEP_STORAGE_KEY);
            clearPersistedDraft();
          }
          showSuccessModal({
            kind: "event",
            outcome: "published",
            id: newId,
            cityField: formData.city,
            slug: eventSlugFromSubmitBody(submitBody),
            publicPath:
              eventPublicPathFromSubmitBody(submitBody) ??
              publicActivityPath(newId, formData.city, eventSlugFromSubmitBody(submitBody)),
          });
          return;
        }

        // Clean up AFTER marking success
        if (mode === "create" && typeof window !== "undefined") {
          localStorage.removeItem(LOCAL_STORAGE_KEY);
          clearPersistedDraft();
        }

        showSuccessModal({
          kind: "event",
          outcome: canPublishContentDirectly(userRole) ? "published" : "submitted",
          id: newId,
          cityField: formData.city,
        });
        return;
      }

      const patchPerf = createClientSavePerf("save-event:client", {
        endpoint: `/api/business/events/${targetId}`,
        payload,
      });
      const patchResponse = await fetch(`/api/business/events/${targetId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      patchPerf.log({ status: patchResponse.status, mode: "pre-submit-save" });

      if (!patchResponse.ok) {
        const errorBody = await patchResponse.json();
        throw new Error(apiErrorMessage(errorBody, "Не удалось сохранить событие"));
      }

      const submitPerf = createClientSavePerf("publish-event:client", {
        endpoint: `/api/business/events/${targetId}/submit`,
      });
      const submitResponse = await fetch(`/api/business/events/${targetId}/submit`, {
        method: "POST",
      });
      submitPerf.log({ status: submitResponse.status, mode: "submit" });

      if (!submitResponse.ok) {
        const errorBody = await submitResponse.json();
        throw new Error(apiErrorMessage(errorBody, "Не удалось отправить на модерацию"));
      }

      const submitBody = await submitResponse.json();

      // Mark as success BEFORE any cleanup or navigation
      setSubmitStatus("success");

      if (isModerationPendingSuccess(userRole, submitBody)) {
        // Clean up AFTER marking success
        if (mode === "create" && typeof window !== "undefined") {
          localStorage.removeItem(LOCAL_STORAGE_KEY);
            localStorage.removeItem(CURRENT_STEP_STORAGE_KEY);
            clearPersistedDraft();
        }
        showSuccessModal({
          kind: "event",
          outcome: "submitted",
          id: targetId,
          cityField: formData.city,
          slug: eventSlugFromSubmitBody(submitBody),
        });
        return;
      }
      if (isPublishedSuccess(submitBody)) {
        // Clean up AFTER marking success
        if (mode === "create" && typeof window !== "undefined") {
          localStorage.removeItem(LOCAL_STORAGE_KEY);
            localStorage.removeItem(CURRENT_STEP_STORAGE_KEY);
            clearPersistedDraft();
        }
        showSuccessModal({
          kind: "event",
          outcome: mode === "edit" ? "changes_published" : "published",
          id: targetId,
          cityField: formData.city,
          slug: eventSlugFromSubmitBody(submitBody),
          publicPath:
            eventPublicPathFromSubmitBody(submitBody) ??
            publicActivityPath(targetId, formData.city, eventSlugFromSubmitBody(submitBody)),
          isEdit: mode === "edit",
        });
        return;
      }

      baselineJsonRef.current = JSON.stringify(formData);
      baselineFormDataRef.current = cloneEventFormData(formData);
      setLastSaved(new Date());

      // Clean up AFTER marking success
      if (mode === "create" && typeof window !== "undefined") {
        localStorage.removeItem(LOCAL_STORAGE_KEY);
        localStorage.removeItem(CURRENT_STEP_STORAGE_KEY);
        clearPersistedDraft();
      }
      showSuccessModal({
        kind: "event",
        outcome: canPublishContentDirectly(userRole)
          ? mode === "edit"
            ? "changes_published"
            : "published"
          : "submitted",
        id: targetId,
        cityField: formData.city,
        isEdit: mode === "edit",
      });
    } catch (error: unknown) {
      console.error("Submit error:", error);
      setSubmitStatus("error");
      toast.error(error instanceof Error ? error.message : "Ошибка отправки");
    } finally {
      console.timeEnd("[publish:event:client]");
      setIsSubmitting(false);
    }
  };

  // Determine if editable
  const isEditable = true; // TODO: Add proper logic

  const displayTitle = resolveDraftTitle(
    formData.title,
    businessFormCopy.event.createTitle,
  );

  // Check if form is valid for submission (only on review step)
  const submitValidation = currentStep === TOTAL_STEPS ? validateForSubmit(formData, validationContext) : { isValid: true };

  // Render current step (config-driven)
  const renderStep = () => {
    // Review step is special case
    if (currentStep === TOTAL_STEPS) {
      return (
        <div className="space-y-4">
          {bookingRecipientRelevant && <EventBookingRecipientNotice state={recipientState} />}
          <Step9Review
            data={formData}
            isSubmitting={isSubmitting}
            submitStatus={submitStatus}
            onGoToStep={handleGoToStep}
            validationContext={validationContext}
            authoritativeScheduleItemCount={scheduleSourceState.itemCount}
          />
        </div>
      );
    }

    // Find step config
    const stepConfig = EVENT_WIZARD_STEPS.find(s => s.id === currentStep);
    if (!stepConfig) return null;

    // Render step component from config
    const StepComponent = stepConfig.component;
    const commonProps = {
      data: formData,
      onChange: handleChange,
      isEditable,
      ctaStepEnabled,
    };

    if (stepConfig.key === "schedule") {
      return (
        <Step4DateTime
          data={formData}
          onChange={handleChange}
          isEditable={isEditable}
          eventId={eventId ?? event?.id}
          onScheduleSourceStateChange={handleScheduleSourceStateChange}
        />
      );
    }

    // Add import-aware context for steps that depend on the current event entity
    if (
      stepConfig.key === "location" ||
      stepConfig.key === "media" ||
      stepConfig.key === "pricing" ||
      stepConfig.key === "contacts" ||
      stepConfig.key === "organizer"
    ) {
      if (stepConfig.key === "organizer" || stepConfig.key === "location") {
        return <StepComponent {...commonProps} eventId={eventId ?? event?.id} />;
      }
      if (stepConfig.key === "pricing") {
        // The recipient is resolved by the server, not inferred from the creator.
        const hasBookingRecipient = recipientState.status === "ready"
          ? Boolean(recipientState.recipient) : undefined;
        return (
          <StepComponent
            {...commonProps}
            wizardSessionId={wizardSessionId}
            eventId={eventId ?? event?.id}
            hasBookingRecipient={hasBookingRecipient}
            eventBookingRecipientNotice={bookingRecipientRelevant ? <EventBookingRecipientNotice state={recipientState} /> : undefined}
            eventBookingQuota={eventBookingQuota}
          />
        );
      }
      return <StepComponent {...commonProps} wizardSessionId={wizardSessionId} eventId={eventId ?? event?.id} />;
    }

    if (stepConfig.key === "basics") {
      return (
        <StepComponent
          {...commonProps}
          checkDuplicates={mode === "create" && surface === "business"}
          eventId={eventId ?? event?.id}
          allowAgeAutoApplyFromDetection={mode === "create"}
          initialTaxonomies={initialStep1Taxonomies}
          aiEnrichment={aiEnrichment}
          aiAppliedFields={aiAppliedFields}
          aiSuggestedFields={aiSuggestedFields}
          onRunAiEnrichment={importedRecordId ? runAiEnrichment : undefined}
          onAiManualOverride={handleAiManualOverride}
          isAiLoading={isAiLoading}
          isAiDone={isAiDone}
          onLoadingGenresChange={setIsLoadingGenres}
        />
      );
    }

    if (stepConfig.key === "faq") {
      return (
        <FaqStep
          kind="event"
          value={formData.faqItems}
          onChange={(faqItems) => handleChange({ faqItems })}
        />
      );
    }

    return <StepComponent {...commonProps} />;
  };

  const nextStepIssues =
    nextAttemptedStep === currentStep && !freeStepNavigation
      ? evaluateEventStepNavigation({
          role: userRole,
          step: currentStep,
          data: formData,
          context: validationContext,
          isLoadingGenres,
        }).issues
      : [];
  const continueHint = formatEventStepNavigationIssues(nextStepIssues);
  const canPrev = true; // Always show back button (on step 1 it goes to returnTo)
  const isReviewStep = currentStep === TOTAL_STEPS;
  const isPublishedEdit =
    mode === "edit" && event?.status === ContentStatus.PUBLISHED;
  const isPublishedEditReview = isPublishedEdit && isReviewStep;

  const progressSteps = useMemo(
    () => [
      ...EVENT_WIZARD_STEPS.map((s) => ({
        id: s.id,
        label: s.shortLabel ?? s.title,
        isComplete: s.isComplete
          ? (s.id === 5
              ? validateStep(5, formData, validationContext).isComplete
              : s.isComplete(formData)) && visitedSteps.has(s.id)
          : false,
        isOptional: s.isOptional ?? false,
        // Фактическая заполненность (для презентации степпера), отдельно от isComplete.
        hasContent: s.hasContent ? s.hasContent(formData) : undefined,
      })),
      { id: TOTAL_STEPS, label: "Проверка", isComplete: false },
    ],
    [formData, visitedSteps, validationContext]
  );

  const actionLabels = useMemo(() => {
    const base = getBusinessFormActionLabels(userRole);
    if (isPublishedEditReview) {
      return {
        ...base,
        submit: "Сохранить изменения",
        submitting: "Сохранение...",
      };
    }
    if (mode !== "edit" || !event?.status) return base;
    const published = event.status === ContentStatus.PUBLISHED;
    return {
      ...base,
      saveDraft: published ? "Сохранить изменения" : "Сохранить",
    };
  }, [userRole, mode, event, isPublishedEditReview]);

  const showSaveDraftInBar = (mode === "edit" || isReviewStep) && !isPublishedEditReview;

  // The server-rendered editor has no event handlers yet. Do not expose an
  // apparently actionable Continue button until this wizard has hydrated.
  const phase = hydrated ? formWizardPhaseFromFlags({ isSaving, isSubmitting }) : "loading";
  const readyActionLabels = hydrated ? actionLabels : { ...actionLabels, next: "Загрузка…" };
  const busyHint =
    isSubmitting
      ? isPublishedEditReview
        ? "Сохраняем изменения… Это может занять несколько секунд."
        : "Публикуем событие… Это может занять несколько секунд."
      : isSaving
        ? "Сохраняем черновик… Это может занять несколько секунд."
        : undefined;

  return (
    <FormWizardShell>
      <FormWizardHeader
        title={displayTitle}
        subtitle={businessFormCopy.stepSubtitle(
          currentStep,
          TOTAL_STEPS,
          currentStep === TOTAL_STEPS
            ? businessFormCopy.reviewStepShortTitle
            : getStepLabel(currentStep)
        )}
        trailing={lastSaved ? businessFormCopy.savedAt(lastSaved) : undefined}
      >
        <MobileEventWizardProgress
          steps={progressSteps}
          currentStep={currentStep}
          onStepChange={handleGoToStep}
        />
      </FormWizardHeader>

      <FormPrimaryContentCard>{renderStep()}</FormPrimaryContentCard>

      <FormStickyActionBar
        phase={phase}
        labels={readyActionLabels}
        showBack={canPrev}
        onBack={handlePrev}
        showSaveDraft={showSaveDraftInBar}
        onSaveDraft={showSaveDraftInBar ? handleSaveDraft : undefined}
        saveDraftDisabled={isSaving || isSubmitting}
        isReviewStep={isReviewStep}
        onContinue={!isReviewStep ? handleNext : undefined}
        continueDisabled={isSaving || isSubmitting}
        preserveContinueFocus
        continueHint={continueHint}
        onSubmit={
          isReviewStep
            ? isPublishedEditReview
              ? handlePublishedReviewSave
              : handleSubmit
            : undefined
        }
        busyHint={busyHint}
        submitDisabled={
          isSubmitting ||
          isSaving ||
          !submitValidation.isValid ||
          submitStatus === "success" ||
          submitStatus === "submitting"
        }
      />

      <ContentSuccessModal
        open={successModalOpen}
        onOpenChange={setSuccessModalOpen}
        state={successState}
      />

      <AlertDialog open={leaveDialogOpen} onOpenChange={onLeaveDialogOpenChange}>
        <AlertDialogContent mobileSheet={false}>
          <AlertDialogHeader>
            <AlertDialogTitle>Уйти из редактора?</AlertDialogTitle>
            <AlertDialogDescription>
              Событие не опубликовано. Сохранить черновик на сервере или выйти без сохранения изменений?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-col gap-2 sm:flex-row sm:justify-end">
            <AlertDialogCancel type="button" disabled={leaveDialogBusy}>
              Отмена
            </AlertDialogCancel>
            <Button
              type="button"
              variant="outline"
              disabled={leaveDialogBusy}
              onClick={handleLeaveDiscard}
            >
              Не сохранять
            </Button>
            <Button variant="business"
              type="button"
              disabled={leaveDialogBusy}
              onClick={() => void handleLeaveSaveDraft()}
            >
              {leaveDialogBusy ? "Сохранение..." : "Сохранить черновик"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </FormWizardShell>
  );
}

export function EventWizard(props: EventWizardProps) {
  return <EventWizardInner {...props} />;
}
