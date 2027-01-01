"use client";

import { classMayOmitPlace } from "./classOfferForm";
import { LeaveEditorDialog } from "@/components/business/wizard/LeaveEditorDialog";
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/lib/toast";
import {
  FormWizardShell,
  FormWizardHeader,
  FormPrimaryContentCard,
  FormStickyActionBar,
  SaveIndicator,
  formatRelativeTimeRu,
  formWizardPhaseFromFlags,
} from "@/components/form-shell";
import { Button } from "@/components/ui/button";
import { MobileWizardProgress } from "@/components/ui/mobile-wizard-progress";
import { getBusinessFormActionLabels, businessFormCopy } from "../businessFormLabels";
import { canPublishContentDirectly } from "@/lib/auth/businessContentAccess";
import { canFreelyNavigateWizard } from "../shared/canFreelyNavigateWizard";
import { formatWizardStepIssues } from "../shared/formatStepIssues";
import { formShellContentWidthClass } from "@/components/form-shell/FormWizardHeader";
import { useHydrated } from "@/hooks/use-hydrated";
import { useWizardSession } from "@/hooks/useWizardSession";
import { useWizardDraft } from "@/hooks/useWizardDraft";
import { useUnsavedChangesNavigationGuard } from "@/hooks/use-unsaved-changes-navigation-guard";

import type { OfferFormData, OfferWizardMode, OfferWizardStepKey, OfferWizardVariant } from "./types";
import { describeContentColumns } from "@/lib/offers/offerPublishedEditGate";
import { getDefaultFormData, hasMeaningfulContent } from "./defaults";
import { getOfferTypeSelection } from "./offerTypeChoices";
import { getPartyDraftMoneyError, validateForSubmit, type ValidationResult } from "./validation";
import { usesPartyStrictMoney } from "@/lib/offers/partyOfferMoney";
import {
  getStepsForOfferType,
  getStepNumber,
  isStepComplete,
  getMissingFieldsForStep,
  getNextStepKey,
  getPreviousStepKey,
  normalizeWizardCompletedSteps,
  ALL_OFFER_WIZARD_STEP_KEYS,
  getV2StepMembers,
} from "./offerWizardSteps.config";
import {
  buildOfferCreatePayload,
  buildOfferUpdatePayload,
  mapOfferToFormData,
} from "./mappers";

import { Step8Review } from "./steps/Step8Review";
import { StepOpeningHours } from "./steps/StepOpeningHours";
import { offerIsClass } from "@/lib/offers/offerClassSchedule";
import { ClassClosedDays, StepClassSchedule } from "./steps/StepClassSchedule";
import { StepBookingMethod } from "./steps/StepBookingMethod";
import { Step4CampSchedule } from "./steps/Step4CampSchedule";
import { Step5Accommodation } from "./steps/Step5Accommodation";
import { campImpliesLodging } from "./campOfferModel";
import type { Role, Offer } from "@prisma/client";
import {
  defaultEditorNav,
  editorOfferEditHref,
  type ContentEditorNav,
  type ContentEditorSurface,
} from "@/lib/content-editor/types";
import { resolveDraftTitle } from "@/lib/content-editor/resolveDraftTitle";
import { ContentSuccessModal } from "@/components/shared/ContentSuccessModal";
import { resolveContentSuccessState } from "@/lib/content-success/resolver";
import type { ContentSuccessPayload, ResolvedContentSuccessState } from "@/lib/content-success/types";

// Import step components
import { Step1Type } from "./steps/Step1Type";
import { Step2Placements } from "./steps/Step2Placements";
import { Step2Information } from "./steps/Step2Information";
import { Step3Media } from "./steps/Step3Media";
import { Step4Conditions } from "./steps/Step4Conditions";
import { Step5Pricing } from "./steps/Step5Pricing";
import { BookingServicesEditor } from "./components/BookingServicesEditor";
import { PartyResourceSchedule } from "./components/PartyResourceSchedule";
import { partyOfferRequiresHallCovers } from "@/lib/offers/partyOfferMedia";
import { Step6Contacts } from "./steps/Step6Contacts";
import { FaqStep } from "../shared/FaqStep";
import { ClassGroupsBlock } from "./components/class/ClassGroupsBlock";
import { ClassPlaceBlock } from "./components/class/ClassPlaceBlock";
import { ClassPreviewCard } from "./components/class/ClassPreviewCard";
import { ClassTeachersBlock } from "./components/class/ClassTeachersBlock";
import { ClassTermsBlock } from "./components/class/ClassTermsBlock";
import { WizardRichTextField } from "@/components/business/wizard/shared/WizardRichTextField";
import { Disclosure } from "./components/class/fields";
import { buildClassContentInput, starterClassGroup, withClassGroups } from "./classOfferForm";
import { syncClassTeachers } from "./classTeachersSync";

// Central, unconditional V2 selection. Return the union type to preserve
// compatibility of legacy branches until the old flow can be deleted.
function activeOfferWizardVariant(): OfferWizardVariant {
  return "v2";
}

interface OfferWizardProps {
  mode: OfferWizardMode;
  offer?: Offer & {
    components?: Parameters<typeof mapOfferToFormData>[0]["components"];
    packageComponentsBaseline?: Parameters<typeof mapOfferToFormData>[0]["packageComponentsBaseline"];
    place?: {
      id: string;
      title: string;
      city?: {
        slug: string;
      } | null;
    } | null;
  };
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
  onComplete?: (offerId: string) => void;
  defaultPlaceId?: string | null;
  creationIntent?: "place" | "classes" | "parties" | "camps";
  editorSurface?: ContentEditorSurface;
  contentEditorNav?: Partial<ContentEditorNav>;
  returnTo?: string;
  /** 1-based шаг в мастере (из query `?step=`). Только для `mode="edit"`. */
  initialStepNumber?: number;
  ctaStepEnabled?: boolean;
  /** Колонки ожидающей ревизии опубликованного оффера (правки автора ждут модерации). */
  pendingRevisionFields?: string[];
  /** Версия операционных данных оффера на момент загрузки редактора (защита от записи устаревшего снимка). */
  operationalVersion?: string;
}

/** Ключ автосейва до миграции на useWizardDraft — подчищается на mount */
const LEGACY_LOCAL_STORAGE_KEY = "offer-wizard-draft";

/** Версия схемы черновика; bump при несовместимом изменении OfferFormData/шагов */
const OFFER_WIZARD_DRAFT_SCHEMA_VERSION = 1;

/** Черновик мастера: данные формы + прогресс прохождения шагов */
interface OfferWizardDraftData {
  formData: OfferFormData;
  completedSteps: OfferWizardStepKey[];
  currentStep: OfferWizardStepKey;
}

type OfferMutationErrorPayload = {
  code?: string;
  error?: string;
  message?: string;
  description?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  formErrors?: string[];
};

const OFFER_API_FIELD_LABELS: Record<string, string> = {
  "selectedPlace.id": "Место",
  kind: "Тип предложения",
  title: "Название",
  shortDescription: "Краткое описание",
  ageMinMonths: "Возраст от",
  ageMaxMonths: "Возраст до",
  coverImage: "Главное изображение",
  videoUrl: "Видео",
  singlePrice: "Цена",
  pricingOptions: "Варианты цен",
  ctaType: "Тип действия",
  phone: "Телефон для связи",
  website: "Ссылка",
  contactPhone: "Контактный телефон",
  contactPhone2: "Дополнительный телефон",
  contactPhone3: "Дополнительный телефон",
  contactWebsite: "Сайт",
  faqItems: "FAQ",
  wizardCompletedSteps: "Прогресс мастера",
  productType: "Тип предложения",
  requestedPlacements: "Сценарии размещения",
  details: "Детали предложения",
  category: "Категория услуги",
  partyLocationType: "Формат проведения",
  minChildren: "Минимум детей",
  maxChildren: "Максимум детей",
  occasions: "Подходящие праздники",
  campProgramType: "Тип программы лагеря",
  campSessions: "Смены лагеря",
  campIncludedMeals: "Питание",
};

class OfferMutationError extends Error {
  description?: string;

  constructor(message: string, description?: string) {
    super(message);
    this.name = "OfferMutationError";
    this.description = description;
  }
}

function isOfferMutationErrorPayload(value: unknown): value is OfferMutationErrorPayload {
  return Boolean(value) && typeof value === "object";
}

function humanizeOfferFieldPath(fieldPath: string): string {
  const directMatch = OFFER_API_FIELD_LABELS[fieldPath];
  if (directMatch) return directMatch;

  const tariff = /classSchedule\.groups\.(\d+)\.tariffs\.(\d+)\./.exec(fieldPath);
  if (tariff) return `группа ${Number(tariff[1]) + 1}, тариф ${Number(tariff[2]) + 1}`;

  const normalized = fieldPath.replace(/\.\d+/g, "");
  const normalizedMatch = OFFER_API_FIELD_LABELS[normalized];
  if (normalizedMatch) return normalizedMatch;

  if (fieldPath.startsWith("pricingOptions.")) return "Варианты цен";
  if (fieldPath.startsWith("campSessions.")) return "Смены лагеря";
  if (fieldPath.startsWith("contactSocialLinks.")) return "Соцсети";
  if (fieldPath.startsWith("faqItems.")) return "FAQ";
  if (fieldPath.startsWith("wizardCompletedSteps.")) return "Прогресс мастера";

  return fieldPath;
}

function describeOfferMutationError(errorData: OfferMutationErrorPayload): {
  message: string;
  description?: string;
} {
  const fieldEntry = Object.entries(errorData.fieldErrors ?? {}).find(
    ([, messages]) => Array.isArray(messages) && messages.length > 0,
  );

  if (fieldEntry) {
    const [fieldPath, messages] = fieldEntry;
    return {
      message: messages?.[0] || errorData.message || errorData.error || "Проверьте поля формы",
      description: `Поле: ${humanizeOfferFieldPath(fieldPath)}`,
    };
  }

  const formError = errorData.formErrors?.[0];
  if (formError) {
    return { message: formError };
  }

  return {
    message: errorData.message || errorData.error || "Проверьте поля формы",
  };
}

async function parseOfferMutationResponse<T>(
  response: Response,
  options: {
    fallbackMessage: string;
    operation: string;
    payload?: unknown;
  },
): Promise<T> {
  const body = await response.json().catch(() => null);

  if (!response.ok) {
    if (isOfferMutationErrorPayload(body) && body.code === "VALIDATION_ERROR") {
      if (process.env.NODE_ENV === "development") {
        console.warn(`[OfferWizard] ${options.operation} validation error`, {
          payload: options.payload,
          response: body,
          status: response.status,
        });
      }

      const described = describeOfferMutationError(body);
      throw new OfferMutationError(described.message, described.description);
    }

    if (isOfferMutationErrorPayload(body)) {
      throw new OfferMutationError(
        body.message || body.error || options.fallbackMessage,
        typeof body.description === "string" ? body.description : undefined,
      );
    }

    throw new OfferMutationError(options.fallbackMessage);
  }

  return body as T;
}

export function OfferWizard({
  mode,
  offer,
  userId,
  userRole,
  onComplete,
  defaultPlaceId,
  creationIntent,
  editorSurface,
  contentEditorNav,
  returnTo,
  initialStepNumber,
  ctaStepEnabled,
  pendingRevisionFields,
  operationalVersion: initialOperationalVersion,
}: OfferWizardProps) {
  // V2 is the only active editor flow for every offer and every user role.
  const variant: OfferWizardVariant = activeOfferWizardVariant();
  const router = useRouter();
  const surface: ContentEditorSurface = editorSurface ?? "business";
  const nav: ContentEditorNav = {
    ...defaultEditorNav(surface, "offer"),
    ...contentEditorNav,
  };
  const afterSubmitDestination = returnTo ?? nav.afterSubmitListPath;
  const isPublishedEditMode = mode === "edit" && offer?.status === "PUBLISHED";
  const freeStepNavigation = canFreelyNavigateWizard(userRole);
  const [successModalOpen, setSuccessModalOpen] = useState(false);
  const [successState, setSuccessState] = useState<ResolvedContentSuccessState | null>(null);
  
  const [formData, setFormData] = useState<OfferFormData>(() => {
    if (mode === "edit" && offer) {
      return mapOfferToFormData(offer);
    }
    const defaults = getDefaultFormData(defaultPlaceId ?? null);
    const selectedType = creationIntent === "place" ? "PLACE_VISIT" : creationIntent === "classes" ? "REGULAR_ACTIVITY" : creationIntent === "parties" ? "PARTY_SERVICE" : creationIntent === "camps" ? "CAMP" : null;
    if (!selectedType) return defaults;
    return { ...defaults, ...getOfferTypeSelection(selectedType),
      ...(selectedType === "REGULAR_ACTIVITY" ? withClassGroups({ ...defaults, schedule: { ...defaults.schedule, bookingMethod: "REQUEST_ONLY" as const } }, [starterClassGroup()]) : {}), ...(selectedType === "CAMP" ? { schedule: { ...defaults.schedule, bookingMethod: "REQUEST_ONLY" as const, legacyBookingMode: null, externalUrl: "" } } : {}) };
  });
  
  // Staff may browse the default step sequence before selecting a format.
  // This fallback affects navigation only, never the submitted formData.
  const navigationOfferType = formData.offerWizardType ?? (freeStepNavigation ? "SINGLE" : null);
  const steps = getStepsForOfferType(navigationOfferType, formData.productType, variant);
  const totalSteps = steps.length;
  
  // Current step key (not number)
  const [currentStepKey, setCurrentStepKey] = useState<OfferWizardStepKey>(() => {
    if (mode !== "edit" || !offer || initialStepNumber == null || initialStepNumber < 1) {
      // Menu intents preselect a category, but users still confirm it on step 1.
      return "type";
    }
    const fd = mapOfferToFormData(offer);
    const initialSteps = getStepsForOfferType(fd.offerWizardType ?? (freeStepNavigation ? "SINGLE" : null), fd.productType, variant);
    const idx = Math.min(initialStepNumber, initialSteps.length) - 1;
    return initialSteps[idx]?.key ?? "type";
  });
  
  // Шаги, явно завершённые пользователем через «Далее» (не выводятся из валидности данных)
  const [completedSteps, setCompletedSteps] = useState<OfferWizardStepKey[]>(() => {
    if (mode === "edit" && offer) {
      // Опубликованное/отправленное предложение: данные уже подтверждены пользователем
      if (offer.status !== "DRAFT") {
        return ALL_OFFER_WIZARD_STEP_KEYS;
      }
      return normalizeWizardCompletedSteps(offer.wizardCompletedSteps);
    }
    return [];
  });

  const markStepCompleted = useCallback((stepKey: OfferWizardStepKey) => {
    setCompletedSteps((prev) => (prev.includes(stepKey) ? prev : [...prev, stepKey]));
  }, []);

  // Инвалидация: completed-шаг, чьи данные стали невалидными, теряет отметку
  // навсегда — обратно только через «Далее» на этом шаге.
  useEffect(() => {
    setCompletedSteps((prev) => {
      const next = prev.filter((key) => isStepComplete(key, formData, variant));
      return next.length === prev.length ? prev : next;
    });
  }, [formData, variant]);

  // Смена любого persisted-типа (даже SINGLE → SINGLE) сбрасывает прогресс:
  // проверки и обязательные поля могут отличаться внутри одного wizardType.
  const prevProductTypeRef = useRef(formData.productType);
  useEffect(() => {
    if (prevProductTypeRef.current !== formData.productType) {
      if (prevProductTypeRef.current !== null) {
        setCompletedSteps([]);
      }
      prevProductTypeRef.current = formData.productType;
    }
  }, [formData.productType]);

  // Normalize current step if offer type changes
  useEffect(() => {
    const currentStepNum = getStepNumber(navigationOfferType, currentStepKey, formData.productType, variant);
    if (currentStepNum === null) {
      setCurrentStepKey("type");
    }
  }, [navigationOfferType, formData.productType, currentStepKey, variant]);
  
  // Дочистка черновика старого формата (до useWizardDraft): не восстанавливаем,
  // формат и ключ несовместимы
  useEffect(() => {
    try {
      localStorage.removeItem(LEGACY_LOCAL_STORAGE_KEY);
    } catch {
      /* noop */
    }
  }, []);

  useEffect(() => {
    if (!defaultPlaceId) return;
    setFormData((prev) => {
      if (prev.placeId || classMayOmitPlace(prev)) return prev;
      return { ...prev, placeId: defaultPlaceId };
    });
  }, [defaultPlaceId]);
  
  const [offerId, setOfferId] = useState<string | null>(
    mode === "edit" && offer ? offer.id : null
  );
  const [isSaving, setIsSaving] = useState(false);
  /** Открытая карточка группы; "" — все свёрнуты. */
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const classGroups = formData.schedule.classSchedule.groups;
  const activeGroupId = selectedGroupId === "" || classGroups.some((group) => group.id === selectedGroupId)
    ? selectedGroupId : classGroups[0]?.id ?? null;
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Expensive business-only editors load only after the author asks for them.
  const [advancedServicesOpen, setAdvancedServicesOpen] = useState(false);
  /** Шаг, на котором «Далее» не прошло: подсказка остаётся у кнопки, пока шаг не заполнен. */
  const [nextAttemptedStepKey, setNextAttemptedStepKey] = useState<OfferWizardStepKey | null>(null);
  const lastContinueAtRef = useRef<number | null>(null);
  const hydrated = useHydrated();
  const [partyScheduleOpen, setPartyScheduleOpen] = useState(false);

  const { wizardSessionId } = useWizardSession({
    userId,
    wizardType: "offer",
    entityId: mode === "edit" ? offer?.id : undefined,
  });

  // ── Черновик (localStorage) + dirty-база для guard'а ───────────────────────
  /** Состояние формы, совпадающее с сервером (edit) или дефолтами (create) */
  const [baselineFormJson, setBaselineFormJson] = useState(() =>
    JSON.stringify(
      mode === "edit" && offer
        ? mapOfferToFormData(offer)
        : getDefaultFormData(defaultPlaceId ?? null),
    ),
  );
  const formJson = useMemo(() => JSON.stringify(formData), [formData]);
  const isDirty = formJson !== baselineFormJson;
  // Do not resend all related hours/exceptions when editing an unrelated field.
  // The original schedule is tracked separately from the overall form dirty flag.
  const scheduleChanged = mode !== "edit" ||
    JSON.stringify(formData.schedule) !==
    JSON.stringify((JSON.parse(baselineFormJson) as OfferFormData).schedule) ||
    // Длительность занятия пересчитывает окончания занятий в расписании.
    (offerIsClass(formData.productType) &&
      formData.classDuration !== (JSON.parse(baselineFormJson) as OfferFormData).classDuration);

  /** Версия операционных данных, на которой построена форма; обновляется из ответа каждого PATCH. */
  const [operationalVersion, setOperationalVersion] = useState<string | undefined>(initialOperationalVersion);

  /** updatedAt оффера, которому соответствует baseline (обновляется после PATCH) */
  const [entityUpdatedAtIso, setEntityUpdatedAtIso] = useState<string | null>(() =>
    mode === "edit" && offer ? new Date(offer.updatedAt).toISOString() : null,
  );

  const draftData = useMemo<OfferWizardDraftData>(
    () => ({ formData, completedSteps, currentStep: currentStepKey }),
    [formData, completedSteps, currentStepKey],
  );

  const draft = useWizardDraft<OfferWizardDraftData>({
    wizardType: "offer",
    mode,
    entityId: mode === "edit" ? offer?.id ?? null : null,
    schemaVersion: OFFER_WIZARD_DRAFT_SCHEMA_VERSION,
    data: draftData,
    enabled: mode === "create" ? hasMeaningfulContent(formData) : isDirty,
    entityUpdatedAt: entityUpdatedAtIso,
  });

  const { leaveDialogOpen, confirmLeave, onLeaveDialogOpenChange, requestLeave } =
    useUnsavedChangesNavigationGuard(
      mode === "edit" && isDirty && !isSaving && !isSubmitting,
    );

  /** Черновик сделан против другой версии оффера (правили в другом месте) */
  const draftConflictsWithEntity =
    mode === "edit" &&
    draft.hasDraft &&
    entityUpdatedAtIso != null &&
    draft.draftEntityUpdatedAt != null &&
    draft.draftEntityUpdatedAt.toISOString() !== entityUpdatedAtIso;

  const handleRestoreDraft = () => {
    const restored = draft.restoreDraft();
    if (!restored) return;
    const defaults = getDefaultFormData(defaultPlaceId ?? null);
    // Restore nested party fields from older draft schema versions without
    // losing defaults added to the wizard later.
    const nextFormData = {
      ...defaults,
      ...restored.formData,
      birthdayDetails: {
        ...defaults.birthdayDetails,
        ...(restored.formData?.birthdayDetails ?? {}),
      },
    };
    if (!nextFormData.placeId && defaultPlaceId && !classMayOmitPlace(nextFormData)) {
      nextFormData.placeId = defaultPlaceId;
    }
    setFormData(nextFormData);
    setCompletedSteps(normalizeWizardCompletedSteps(restored.completedSteps));
    const nextSteps = getStepsForOfferType(nextFormData.offerWizardType ?? (freeStepNavigation ? "SINGLE" : null), nextFormData.productType, variant);
    setCurrentStepKey(
      nextSteps.some((s) => s.key === restored.currentStep)
        ? restored.currentStep
        : "type",
    );
  };

  useEffect(() => {
    if (formData.offerWizardType !== "CAMP") return;
    if (!campImpliesLodging(formData.campProgramType)) return;
    if (formData.accommodationProvided) return;
    setFormData((prev) => ({ ...prev, accommodationProvided: true }));
  }, [
    formData.offerWizardType,
    formData.campProgramType,
    formData.accommodationProvided,
  ]);

  // Auto-determine intent and CTA
  useEffect(() => {
    if (formData.offerKind) {
      // Persisted productType is authoritative. Legacy offerKind alone
      // misclassified visits as birthdays and camp programs as one-off visits.
      const intent = formData.productType
        ? getOfferTypeSelection(formData.productType).intent
        : formData.offerKind === "course"
          ? formData.durationType === "recurring" || formData.durationType === "camp"
            ? "занятия"
            : "куда_пойти"
          : "день_рождения";

      if (intent && intent !== formData.intent) {
        setFormData(prev => ({ ...prev, intent }));
      }

      const suggestedCTA =
        formData.offerKind === "course" ? "записаться" : "отправить_заявку";

      if (suggestedCTA && !formData.ctaType) {
        setFormData(prev => ({ ...prev, ctaType: suggestedCTA }));
      }
    }
  }, [formData.ctaType, formData.durationType, formData.intent, formData.offerKind, formData.productType]);

  const handleChange = useCallback(
    (
      updates:
        | Partial<OfferFormData>
        | ((prev: OfferFormData) => Partial<OfferFormData>),
    ) => {
      setFormData((prev) => {
        const patch = typeof updates === "function" ? updates(prev) : updates;
        return { ...prev, ...patch };
      });
    },
    [],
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

  // Navigation by step key
  const handleNext = () => {
    const complete = isStepComplete(currentStepKey, formData, variant);
    if (!complete && !freeStepNavigation) {
      // The reason stays next to «Далее» (as in EventWizard), not in a disappearing notification.
      // Checked before the double-tap guard: a blocked tap must always show why.
      setNextAttemptedStepKey(currentStepKey);
      return;
    }
    // A double tap on mobile must not skip the next step.
    const now = performance.now();
    if (lastContinueAtRef.current !== null && now - lastContinueAtRef.current < 350) return;
    lastContinueAtRef.current = now;
    setNextAttemptedStepKey(null);
    // Skipped incomplete steps are never marked complete.
    if (complete) markStepCompleted(currentStepKey);
    const nextKey = getNextStepKey(navigationOfferType, currentStepKey, formData.productType, variant);
    if (nextKey) {
      setCurrentStepKey(nextKey);
    }
  };

  const handlePrev = () => {
    const prevKey = getPreviousStepKey(navigationOfferType, currentStepKey, formData.productType, variant);
    if (prevKey) {
      setCurrentStepKey(prevKey);
    } else {
      // Уход из мастера: в edit-режиме с несохранёнными правками — через guard
      requestLeave(afterSubmitDestination);
    }
  };

  const handleGoToStep = (step: number) => {
    const stepDef = steps[step - 1];
    if (stepDef) {
      setCurrentStepKey(stepDef.key);
    }
  };

  /** Перед сохранением педагоги попадают в общую базу бизнеса. Сотрудник правит чужое предложение, его базу не трогаем. */
  const withSavedTeachers = async (form: OfferFormData): Promise<OfferFormData> => {
    if (!offerIsClass(form.productType) || form.classContent.teachers.length === 0 || canPublishContentDirectly(userRole)) return form;
    const saved = (JSON.parse(baselineFormJson) as OfferFormData).classContent.teachers;
    const teachers = await syncClassTeachers(form.classContent.teachers, saved);
    if (teachers.every((teacher, index) => teacher === form.classContent.teachers[index])) return form;
    const teacherIds = new Map(teachers.map((teacher) => [teacher.id, teacher.teacherId]));
    setFormData((prev) => ({
      ...prev,
      classContent: {
        ...prev.classContent,
        teachers: prev.classContent.teachers.map((teacher) => ({
          ...teacher, teacherId: teacherIds.get(teacher.id) ?? teacher.teacherId,
        })),
      },
    }));
    return { ...form, classContent: { ...form.classContent, teachers } };
  };

  /** Уже отправленное предложение: подставленные формат и возраст групп не считаем правкой автора. */
  const isClassContentUnchanged = (form: OfferFormData) =>
    mode === "edit" && offer?.status !== "DRAFT" &&
    JSON.stringify(buildClassContentInput(form)) ===
      JSON.stringify(buildClassContentInput(JSON.parse(baselineFormJson) as OfferFormData));

  // Save as draft
  const handleSaveDraft = async (continueOnCurrentStep = false) => {
    if (isSaving || isSubmitting) return;
    const draftMoneyError = getPartyDraftMoneyError(formData);
    if (draftMoneyError) {
      toast.error(draftMoneyError);
      return;
    }
    setIsSaving(true);
    
    try {
      const form = await withSavedTeachers(formData);
      const canDirectPublish = canPublishContentDirectly(userRole);
      const placeId = form.placeId ?? undefined;

      if (mode === "create" && !placeId && !classMayOmitPlace(form)) {
        toast.error("Не выбрано место для предложения");
        return;
      }

      if (offerId) {
        const payload = buildOfferUpdatePayload(form, {
          // Saving a DRAFT must never publish it, including for ADMIN/MODERATOR.
          // Existing published offers retain their direct-edit behavior.
          ...(mode === "edit" && canDirectPublish && offer?.status !== "DRAFT"
            ? { status: "PUBLISHED" as const } : {}),
          wizardCompletedSteps: completedSteps,
          includeSchedule: variant === "v2" && scheduleChanged,
          classContentUnchanged: isClassContentUnchanged(form),
          // Новое предложение тоже черновик: `offer` появляется только при редактировании.
          preserveClassPricingDraft: mode === "create" || offer?.status === "DRAFT",
          previousSchedule: (JSON.parse(baselineFormJson) as OfferFormData).schedule,
          previousClassDuration: (JSON.parse(baselineFormJson) as OfferFormData).classDuration,
        });
        const response = await fetch(`/api/business/offers/${offerId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...payload, expectedOperationalVersion: operationalVersion }),
        });

        // Сервер сохранил правки: локальный черновик не нужен, dirty-база — текущее состояние
        const saved = await parseOfferMutationResponse<{
          updatedAt?: string;
          operationalVersion?: string;
          packageComponentsState?: { rows: import("./types").PackageComponentFormRow[]; baseline: import("./types").PackageComponentFormRow[] };
          moderationNotice?: { message: string };
        }>(response, {
          fallbackMessage: "Failed to update draft",
          operation: "update draft",
          payload,
        });
        if (saved?.operationalVersion) setOperationalVersion(saved.operationalVersion);
        if (saved?.updatedAt) {
          setEntityUpdatedAtIso(new Date(saved.updatedAt).toISOString());
        }
        // Контентные правки опубликованного предложения сервер сохранил как ревизию (ждёт модерации),
        // операционные применил сразу — форма считается сохранённой.
        if (saved?.moderationNotice?.message) toast.info(saved.moderationNotice.message);
        const savedForm = saved?.packageComponentsState ? {
          ...formData, packageComponents: saved.packageComponentsState.rows,
          packageComponentsBaseline: saved.packageComponentsState.baseline,
        } : form;
        if (savedForm !== form) setFormData(savedForm);
        setBaselineFormJson(JSON.stringify(savedForm));
        draft.markClean();
      } else {
        if (!placeId && !classMayOmitPlace(form)) {
          toast.error("Не выбрано место для предложения");
          return;
        }
        const createPayload = buildOfferCreatePayload(form, {
          status: "DRAFT",
          wizardCompletedSteps: completedSteps,
          createRequestId: draft.createRequestId,
          includeSchedule: variant === "v2" && scheduleChanged,
        });
        const response = await fetch("/api/business/offers", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(createPayload),
        });

        const data = await parseOfferMutationResponse<{
          id: string;
          slug?: string | null;
          place?: { city?: { slug?: string | null } | null } | null;
        }>(response, {
          fallbackMessage: "Failed to create draft",
          operation: "create draft",
          payload: createPayload,
        });
        setOfferId(data.id);
        draft.markClean();

        if (continueOnCurrentStep) {
          // The saved offer ID is required by the existing booking and resource APIs.
          // Resume on the exact step, using server-loaded data and edit permissions.
          router.replace(`${editorOfferEditHref(data.id)}?step=${currentStepNum}`);
          return;
        }

        if (onComplete) {
          onComplete(data.id);
        } else {
          router.replace(editorOfferEditHref(data.id));
        }
        showSuccessModal({
          kind: "offer",
          outcome: "draft_saved",
          id: data.id,
          isEdit: false,
        });
        return;
      }

      showSuccessModal({
        kind: "offer",
        // Опубликованный оффер: принятые операционные правки (цены, расписание, контакты) уже живые.
        outcome: mode === "edit" && isPublishedEditMode ? "changes_published" : "draft_saved",
        id: offerId!,
        isEdit: true,
        slug: offer?.slug ?? null,
        citySlug: offer?.place?.city?.slug ?? null,
        offerKind: form.offerKind,
        offerDurationType: form.durationType,
        offerCampProgramType: form.campProgramType,
      });
    } catch (error: unknown) {
      console.error("Save draft error:", error);
      const description =
        error instanceof OfferMutationError ? error.description : undefined;
      toast.error(error instanceof Error ? error.message : "Ошибка сохранения", description
        ? { description }
        : undefined);
    } finally {
      setIsSaving(false);
    }
  };

  // Submit for moderation
  const handleSubmit = async () => {
    if (isSubmitting) return;
    const validation = validateForSubmit(formData, variant);
    
    if (!validation.isComplete) {
      toast.error(validation.errors[0] || "Заполните все обязательные поля");
      return;
    }
    
    setIsSubmitting(true);
    
    try {
      const form = await withSavedTeachers(formData);
      const placeId = form.placeId ?? undefined;

      if (mode === "create" && !placeId && !classMayOmitPlace(form)) {
        toast.error("Выберите своё место на шаге «Контакты» перед публикацией");
        return;
      }

      if (!offerId) {
        if (!placeId && !classMayOmitPlace(form)) {
          toast.error("Выберите своё место на шаге «Контакты» перед публикацией");
          return;
        }
        const finalStatus = canPublishContentDirectly(userRole) ? "PUBLISHED" : "PENDING";
        const createPayload = buildOfferCreatePayload(form, {
          status: finalStatus,
          wizardCompletedSteps: completedSteps,
          createRequestId: draft.createRequestId,
          includeSchedule: variant === "v2" && scheduleChanged,
        });
        const createResponse = await fetch("/api/business/offers", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(createPayload),
        });

        const createData = await parseOfferMutationResponse<{
          id: string;
          slug?: string | null;
          place?: { city?: { slug?: string | null } | null } | null;
        }>(createResponse, {
          fallbackMessage: "Failed to create offer",
          operation: "create offer",
          payload: createPayload,
        });
        setOfferId(createData.id);

        draft.markClean();
        showSuccessModal({
          kind: "offer",
          outcome: finalStatus === "PUBLISHED" ? "published" : "submitted",
          id: createData.id,
          isEdit: false,
          slug: createData.slug ?? null,
          citySlug: createData.place?.city?.slug ?? null,
          offerKind: form.productType === "ONE_TIME_ACTIVITY" ? "EVENT" : form.offerKind,
          offerDurationType: form.durationType,
          offerCampProgramType: form.campProgramType,
          offerProductType: form.productType,
          firstPublication: true,
        });
        return;
      }

      const canDirectPublish = canPublishContentDirectly(userRole);
      const updatePayload = buildOfferUpdatePayload(form, {
        status: canDirectPublish ? "PUBLISHED" : "PENDING",
        classContentUnchanged: isClassContentUnchanged(form),
        wizardCompletedSteps: completedSteps,
        includeSchedule: variant === "v2" && scheduleChanged,
        previousSchedule: (JSON.parse(baselineFormJson) as OfferFormData).schedule,
        previousClassDuration: (JSON.parse(baselineFormJson) as OfferFormData).classDuration,
      });
      const response = await fetch(`/api/business/offers/${offerId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...updatePayload, expectedOperationalVersion: operationalVersion }),
      });

      const submitted = await parseOfferMutationResponse<{
        packageComponentsState?: { rows: import("./types").PackageComponentFormRow[]; baseline: import("./types").PackageComponentFormRow[] };
        updatedAt?: string;
        operationalVersion?: string;
        moderationNotice?: { message: string };
      }>(response, {
        fallbackMessage: "Failed to submit offer",
        operation: "submit offer",
        payload: updatePayload,
      });

      // Версия для защиты от устаревшего снимка: после успешной записи следующая правка идёт от неё.
      if (submitted?.updatedAt) setEntityUpdatedAtIso(new Date(submitted.updatedAt).toISOString());
      if (submitted?.operationalVersion) setOperationalVersion(submitted.operationalVersion);
      if (submitted?.moderationNotice?.message) toast.info(submitted.moderationNotice.message);
      const revisionSentToModeration = Boolean(submitted?.moderationNotice);
      const submittedForm = submitted?.packageComponentsState ? {
        ...formData, packageComponents: submitted.packageComponentsState.rows,
        packageComponentsBaseline: submitted.packageComponentsState.baseline,
      } : form;
      if (submittedForm !== form) setFormData(submittedForm);
      setBaselineFormJson(JSON.stringify(submittedForm));
      draft.markClean();
      showSuccessModal({
        kind: "offer",
        // Опубликованный оффер: принятые правки уже живые (контент, если был, уйдёт модератору отдельно).
        outcome: revisionSentToModeration
          ? "submitted"
          : isPublishedEditMode
            ? "changes_published"
            : canDirectPublish
              ? "published"
              : "submitted",
        id: offerId,
        isEdit: mode === "edit",
        slug: offer?.slug ?? null,
        citySlug: offer?.place?.city?.slug ?? null,
        offerKind: form.offerKind,
        offerDurationType: form.durationType,
        offerCampProgramType: form.campProgramType,
        offerProductType: form.productType,
        firstPublication: !isPublishedEditMode && !revisionSentToModeration,
      });
    } catch (error: unknown) {
      console.error("Submit error:", error);
      const description =
        error instanceof OfferMutationError ? error.description : undefined;
      toast.error(error instanceof Error ? error.message : "Ошибка отправки", description
        ? { description }
        : undefined);
    } finally {
      setIsSubmitting(false);
    }
  };

  const isEditable = true;

  // Render current step
  const renderStep = () => {
    if (currentStepKey === "review") {
      return (
        <Step8Review
          data={formData}
          isSubmitting={isSubmitting}
          onGoToStep={handleGoToStep}
          validation={submitValidation}
          variant={variant}
          navigationType={navigationOfferType}
        />
      );
    }
    
    const commonProps = {
      data: formData,
      onChange: handleChange,
      isEditable,
      ctaStepEnabled,
    };
    
    const groupProps = { data: formData, onChange: handleChange, isEditable, activeGroupId, onActiveGroupChange: setSelectedGroupId };

    const renderBlock = (key: OfferWizardStepKey): React.ReactNode => {
      switch (key) {
        case "type":
          return <Step1Type {...commonProps} showCategories={variant === "v2"} />;
        case "placements":
          return <Step2Placements {...commonProps} v2 />;
        case "details":
          return <Step2Information {...commonProps} v2 />;
        case "photo":
          return <Step3Media {...commonProps} wizardSessionId={wizardSessionId} />;
        case "conditions":
          return <Step4Conditions {...commonProps} />;
        case "campSchedule":
          return <Step4CampSchedule {...commonProps} v2={variant === "v2"} />;
        case "accommodation":
          return <Step5Accommodation {...commonProps} />;
        case "price":
          return (
            <div className="space-y-6">
              <Step5Pricing {...commonProps} hideCta={variant === "v2"} />
              {variant === "v2" && formData.productType !== "CAMP" && !offerIsClass(formData.productType) && (
                <div className="space-y-3 rounded-2xl border border-border/70 p-4">
                  {!advancedServicesOpen ? (
                    <>
                      <p className="text-sm text-muted-foreground">
                        Если у вас одна цена без допуслуг, можно сразу продолжить.
                      </p>
                      <Button type="button" variant="outline" className="h-auto min-h-11 max-w-full whitespace-normal" onClick={() => setAdvancedServicesOpen(true)}>
                        Настроить дополнительные услуги и цены (необязательно)
                      </Button>
                    </>
                  ) : !offerId ? (
                    <div className="space-y-3">
                      <p className="text-sm">
                        Чтобы добавить допуслуги, сначала сохраните предложение как черновик.
                        После сохранения вы вернётесь к этому шагу.
                      </p>
                      {formData.placeId || classMayOmitPlace(formData) ? (
                        <Button variant="business" type="button" disabled={isSaving || isSubmitting} onClick={() => void handleSaveDraft(true)}>
                          {isSaving ? "Сохраняем…" : "Сохранить черновик и продолжить"}
                        </Button>
                      ) : (
                        <>
                          <p className="text-sm text-muted-foreground">
                            Для первого сохранения пока нужно выбрать место в разделе «Условия и контакты».
                          </p>
                          <Button type="button" variant="outline"
                            onClick={() => setCurrentStepKey("terms")}>
                            Указать место и контакты
                          </Button>
                        </>
                      )}
                    </div>
                  ) : (
                    <BookingServicesEditor offerId={offerId} strictMoney={usesPartyStrictMoney(formData.productType)} />
                  )}
                </div>
              )}
            </div>
          );
        case "openingHours":
          return <StepOpeningHours {...commonProps} />;
        case "classSchedule":
          return formData.productType === "ONE_TIME_ACTIVITY" ? <StepClassSchedule {...commonProps} /> : null;
        case "classPlace":
          return <ClassPlaceBlock {...commonProps} />;
        case "classGroups":
          return (
            <div className="space-y-6">
              <ClassGroupsBlock {...groupProps} />
              {formData.productType === "REGULAR_ACTIVITY" ? (
                <WizardRichTextField label="Скидки и что входит в стоимость" helperText="Необязательно. Относится ко всем группам."
                  placeholder="Материалы входят в цену, второму ребёнку скидка…" value={formData.promotionDetails}
                  onChange={(promotionDetails) => handleChange({ promotionDetails })} disabled={!isEditable} minHeight={120} />
              ) : null}
            </div>
          );
        case "classTeachers":
          return <ClassTeachersBlock {...commonProps} />;
        case "classTerms":
          return (
            <div className="space-y-3">
              <Disclosure title="Условия для родителей"><ClassTermsBlock {...commonProps} /></Disclosure>
              <Disclosure title="Выходные и особые дни"><ClassClosedDays {...commonProps} /></Disclosure>
            </div>
          );
        case "bookingMethod":
          return (
            <StepBookingMethod
              {...commonProps}
              externalUrlLocked={isPublishedEditMode && !canPublishContentDirectly(userRole)}
            />
          );
        case "contacts":
          return <Step6Contacts {...commonProps} placeFixed={offerIsClass(formData.productType) && Boolean(formData.placeId)}
            withoutPlace={!formData.placeId && classMayOmitPlace(formData)} />;
        case "faq":
          return (
            <FaqStep
              kind="offer"
              value={formData.faqItems}
              onChange={(faqItems) => handleChange({ faqItems })}
            />
          );
        default:
          return null;
      }
    };

    // Новый мастер: шаг собран из существующих блоков (поля переезжают в следующих PR).
    if (
      variant === "v2" &&
      (currentStepKey === "about" ||
        currentStepKey === "services" ||
        currentStepKey === "schedule" ||
        currentStepKey === "terms")
    ) {
      const members = getV2StepMembers(currentStepKey, formData);
      // FAQ уже внутри «Дополнительно» блока «Детали» — отдельный блок не добавляем (иначе два редактора на одном состоянии).
      const blocks: OfferWizardStepKey[] = members;
      if (blocks.length === 0) {
        return (
          <p className="text-sm text-muted-foreground">
            Расписание для этого формата появится на следующем этапе.
          </p>
        );
      }
      return (
        <div className="space-y-10">
          {blocks.map((key) => (
            <div key={key}>{renderBlock(key)}</div>
          ))}
          {currentStepKey === "schedule" &&
            (formData.productType === "PARTY_SERVICE" || formData.productType === "PARTY_PACKAGE") && (
              <div className="space-y-3 rounded-2xl border border-border/70 p-4">
                {!partyScheduleOpen ? (
                  <>
                    <p className="text-sm text-muted-foreground">
                      Если вы принимаете заявки и подтверждаете время самостоятельно, этот блок не нужен.
                    </p>
                    <Button type="button" variant="outline" onClick={() => setPartyScheduleOpen(true)}>
                      Настроить свободные интервалы для бронирования (необязательно)
                    </Button>
                  </>
                ) : !offerId ? (
                  <div className="space-y-3">
                    <p className="text-sm">
                      Чтобы настроить свободное время, сохраните черновик. Вы вернётесь к расписанию.
                    </p>
                    {formData.placeId ? (
                      <Button variant="business" type="button" disabled={isSaving || isSubmitting} onClick={() => void handleSaveDraft(true)}>
                        {isSaving ? "Сохраняем…" : "Сохранить черновик и продолжить"}
                      </Button>
                    ) : (
                      <Button type="button" variant="outline" onClick={() => setCurrentStepKey("terms")}>
                        Сначала указать место и контакты
                      </Button>
                    )}
                  </div>
                ) : (
                  <PartyResourceSchedule offerId={offerId}
                    hallCoverRequired={partyOfferRequiresHallCovers({ productType: formData.productType, category: formData.partyCategory })} />
                )}
              </div>
            )}
        </div>
      );
    }

    return renderBlock(currentStepKey);
  };

  const currentStepNum = getStepNumber(navigationOfferType, currentStepKey, formData.productType, variant) || 1;
  const canNext = currentStepKey !== "review" && currentStepNum < totalSteps;
  const canPrev = true;
  const isReviewStep = currentStepKey === "review";
  const isChoosingOfferType = currentStepKey === "type" && !formData.productType;

  const submitValidation: ValidationResult = isReviewStep
    ? validateForSubmit(formData, variant)
    : { isValid: true, isComplete: true, errors: [], warnings: [] };

  // Эффективный статус: шаг пройден через «Далее» И его данные всё ещё валидны.
  // «Проверка» — только когда эффективно завершены все предыдущие шаги.
  const progressSteps = useMemo(() => {
    const isEffectivelyCompleted = (key: OfferWizardStepKey): boolean => {
      if (!completedSteps.includes(key) || !isStepComplete(key, formData, variant)) {
        return false;
      }
      if (key === "review") {
        return steps.every(
          (s) => s.key === "review" || isEffectivelyCompleted(s.key),
        );
      }
      return true;
    };

    const effective = steps.map((s) => isEffectivelyCompleted(s.key));
    const firstIncompleteIdx = effective.findIndex((done) => !done);

    return steps.map((s, idx) => ({
      id: idx + 1,
      label: s.shortLabel,
      isComplete: effective[idx],
      // Кликабельны: completed-шаги, текущий и первый незавершённый
      isDisabled:
        !freeStepNavigation &&
        !isPublishedEditMode &&
        !effective[idx] && idx + 1 !== currentStepNum && idx !== firstIncompleteIdx,
    }));
  }, [completedSteps, currentStepNum, formData, freeStepNavigation, isPublishedEditMode, steps, variant]);

  // Server-rendered markup has no handlers yet: do not offer an actionable «Далее» before hydration.
  const phase = hydrated ? formWizardPhaseFromFlags({ isSaving, isSubmitting }) : "loading";
  const continueHint =
    nextAttemptedStepKey === currentStepKey && !freeStepNavigation && !isStepComplete(currentStepKey, formData, variant)
      ? (() => {
          const missing = formatWizardStepIssues(getMissingFieldsForStep(currentStepKey, formData, variant));
          return missing ? `Заполните: ${missing}` : "Заполните обязательные поля этого шага";
        })()
      : undefined;
  const busyHint = isSubmitting
    ? isPublishedEditMode
      ? "Сохраняем изменения… Это может занять несколько секунд."
      : "Отправляем предложение… Это может занять несколько секунд."
    : isSaving
      ? "Сохраняем черновик… Это может занять несколько секунд."
      : undefined;
  const actionLabels = useMemo(() => {
    const base = getBusinessFormActionLabels(userRole);
    if (mode === "edit") {
      return {
        ...base,
        saveDraft: "Сохранить изменения",
        savingDraft: "Сохранение...",
      };
    }
    return base;
  }, [userRole, mode]);
  const readyActionLabels = hydrated ? actionLabels : { ...actionLabels, next: "Загрузка…" };
  const showSaveDraftInBar = mode === "edit" || isReviewStep;

  const currentStepDef = steps.find(s => s.key === currentStepKey);
  const stepTitle = currentStepDef?.title || "Шаг";
  const subtitle = isChoosingOfferType
    ? "Выберите формат, с которого начнём"
    : businessFormCopy.stepSubtitle(
        currentStepNum,
        totalSteps,
        isReviewStep ? businessFormCopy.reviewStepShortTitle : stepTitle,
      );

  const displayTitle = resolveDraftTitle(
    formData.title,
    businessFormCopy.offer.createTitle,
  );

  return (
    <FormWizardShell surface={surface}>
      <FormWizardHeader
        title={displayTitle}
        subtitle={subtitle}
        trailing={
          <SaveIndicator
            status={draft.status}
            lastSavedAt={draft.lastSavedAt}
            onRetry={draft.retry}
          />
        }
      >
        {(!isChoosingOfferType || freeStepNavigation) ? (
          <MobileWizardProgress
            steps={progressSteps}
            currentStep={currentStepNum}
            onStepChange={handleGoToStep}
          />
        ) : null}
      </FormWizardHeader>

      {draft.hasDraft && (
        <div className={`${formShellContentWidthClass} px-4 pt-4 sm:px-6 lg:px-8`}>
          <div className="flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-amber-900">
              {draftConflictsWithEntity ? (
                <>
                  Предложение было изменено после сохранения черновика
                  {draft.draftSavedAt
                    ? ` (черновик — ${formatRelativeTimeRu(draft.draftSavedAt)})`
                    : ""}
                  . Какую версию использовать?
                </>
              ) : (
                <>
                  У вас есть незавершённый черновик
                  {draft.draftSavedAt
                    ? ` (${formatRelativeTimeRu(draft.draftSavedAt)})`
                    : ""}
                  . Продолжить с него?
                </>
              )}
            </p>
            <div className="flex shrink-0 gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => draft.discardDraft()}
              >
                {draftConflictsWithEntity
                  ? "Взять актуальную версию"
                  : "Начать заново"}
              </Button>
              <Button variant="business" size="sm" onClick={handleRestoreDraft}>
                {draftConflictsWithEntity ? "Применить черновик" : "Продолжить"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {pendingRevisionFields && pendingRevisionFields.length > 0 ? (
        <div className={`${formShellContentWidthClass} px-4 pt-4 sm:px-6 lg:px-8`}>
          <p
            role="status"
            className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          >
            Правки ждут модерации: {describeContentColumns(pendingRevisionFields)}. На сайте пока прежняя версия;
            здесь показаны ваши предложенные значения.
          </p>
        </div>
      ) : null}
      <FormPrimaryContentCard>
        {offerIsClass(formData.productType) && currentStepKey !== "type" ? (
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
            <div className="min-w-0">{renderStep()}</div>
            <div className="hidden lg:block"><div className="sticky top-24"><ClassPreviewCard data={formData} /></div></div>
          </div>
        ) : renderStep()}
      </FormPrimaryContentCard>

      <FormStickyActionBar
        phase={phase}
        labels={readyActionLabels}
        showBack={canPrev}
        onBack={handlePrev}
        showSaveDraft={showSaveDraftInBar}
        onSaveDraft={showSaveDraftInBar ? () => { void handleSaveDraft(); } : undefined}
        saveDraftDisabled={isSaving || isSubmitting}
        isReviewStep={isReviewStep}
        onContinue={!isReviewStep ? handleNext : undefined}
        continueDisabled={!canNext || isSaving || isSubmitting}
        preserveContinueFocus
        continueHint={continueHint}
        busyHint={busyHint}
        onSubmit={isReviewStep ? handleSubmit : undefined}
        submitDisabled={
          isSubmitting || isSaving || !submitValidation.isComplete
        }
      />

      <LeaveEditorDialog
        open={leaveDialogOpen}
        onOpenChange={onLeaveDialogOpenChange}
        title="Уйти со страницы?"
        description="Изменения не сохранены на сервере. Черновик остаётся на этом устройстве — вы сможете продолжить позже."
        onLeave={confirmLeave}
      />

      <ContentSuccessModal
        open={successModalOpen}
        onOpenChange={setSuccessModalOpen}
        state={successState}
      />
    </FormWizardShell>
  );
}
