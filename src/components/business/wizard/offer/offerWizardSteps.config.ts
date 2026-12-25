/**
 * Offer Wizard Steps Configuration by Type
 * 
 * Defines step sequences for different offer types:
 * - SINGLE: Разовое занятие
 * - REGULAR: Регулярные занятия
 * - CAMP: Лагерь / смена
 */

import { classMayOmitPlace } from "./classOfferForm";
import type { ReviewSection } from "../shared/types";
import type {
  OfferWizardType,
  OfferWizardStepKey,
  OfferWizardVariant,
  OfferFormData,
  OfferProductType,
} from "./types";
import { validatePublicationAccess } from "@/features/publication-access/validation";
import { showCampLodgingFormFields } from "./campOfferModel";
import { isOfferContactsComplete } from "./contacts";
import { getPartyFieldRules } from "@/lib/offers/partyCategoryFields";
import { getScheduleMissingFields } from "@/lib/offers/offerSchedule";
import { getClassScheduleMissingFields, offerIsClass } from "@/lib/offers/offerClassSchedule";
import { getClassChecks } from "./classOfferForm";
import { getCampShiftMissingFields } from "./campOfferModel";
import {
  type OfferWizardStepDef,
  V2_STEPS,
  getV2StepsForProductType,
  getV2StepMembers,
  isV2CompositeStepKey,
  v2StepDefWithoutKey,
} from "./offerWizardV2Steps";
export type { OfferWizardStepDef } from "./offerWizardV2Steps";
export { V2_STEPS, V2_STEP_KEYS, getV2StepMembers, isV2CompositeStepKey } from "./offerWizardV2Steps";
import { getRichTextLength } from "@/lib/richtext/utils";
import { usesPartyStrictMedia } from "@/lib/offers/partyOfferMedia";


/** Все возможные ключи шагов мастера (для нормализации данных из БД/localStorage). */
export const ALL_OFFER_WIZARD_STEP_KEYS: OfferWizardStepKey[] = [
  "type",
  "placements",
  "details",
  "photo",
  "conditions",
  "campSchedule",
  "accommodation",
  "price",
  "contacts",
  "faq",
  "about",
  "services",
  "schedule",
  "terms",
  "review",
];

/** Отфильтровать сырое значение (БД/localStorage) до валидных ключей шагов. */
export function normalizeWizardCompletedSteps(raw: unknown): OfferWizardStepKey[] {
  if (!Array.isArray(raw)) return [];
  return ALL_OFFER_WIZARD_STEP_KEYS.filter((key) => raw.includes(key));
}

/**
 * Legacy export for backward compatibility
 * Maps to getStepsForOfferType
 */
export const OFFER_WIZARD_STEPS: OfferWizardStepDef[] = [];

/**
 * Legacy export for backward compatibility
 */
export const TOTAL_CONTENT_STEPS = 0;

/**
 * Legacy export for backward compatibility
 */
export function getStepLabel(stepId: number): string {
  return `Шаг ${stepId}`;
}

/**
 * Legacy export for backward compatibility
 */
export function buildReviewSections(_data: OfferFormData): ReviewSection[] {
  void _data;
  return [];
}

/**
 * Step definitions for each offer type
 * Returns array of steps in order, with proper numbering
 */
export function getStepsForOfferType(
  type: OfferWizardType | null,
  productType?: OfferProductType | null,
  variant: OfferWizardVariant = "v1",
): OfferWizardStepDef[] {
  if (variant === "v2") return getV2StepsForProductType(productType);
  if (!type) return [];

  const priceStepTitle = type === "CAMP" ? "Участие" : "Цена";
  const priceStepDescription =
    type === "CAMP"
      ? "Способ участия и условия получения"
      : "Стоимость, способ участия и условия получения";
  const priceStepShortLabel = type === "CAMP" ? "Участие" : "Цена";

  const baseSteps: Record<OfferWizardStepKey, Omit<OfferWizardStepDef, "key">> = {
    type: {
      title: "Что вы хотите предложить семьям?",
      description: "Выберите подходящий вариант. Детали уточним дальше.",
      shortLabel: "Формат",
    },
    placements: {
      title: "О празднике",
      description: "Главные условия вашего предложения",
      shortLabel: "Праздник",
    },
    details: {
      title: "Детали",
      description: "Основная информация о предложении",
      shortLabel: "Детали",
    },
    photo: {
      title: "Фото и видео",
      description: "Фото предложения и видео",
      shortLabel: "Фото",
    },
    conditions: {
      title: "Условия",
      description: "Формат и условия предложения",
      shortLabel: "Условия",
    },
    campSchedule: {
      title: "Смены и расписание",
      description: "Укажите даты, формат пребывания и расписание смены",
      shortLabel: "Смены",
    },
    accommodation: {
      title: "Размещение",
      description: "Расскажите о бытовых условиях, питании и трансфере",
      shortLabel: "Размещение",
    },
    price: {
      title: priceStepTitle,
      description: priceStepDescription,
      shortLabel: priceStepShortLabel,
    },
    contacts: {
      title: "Контакты",
      description: "Адрес, телефоны, сайт и социальные сети",
      shortLabel: "Контакты",
    },
    faq: {
      title: "Частые вопросы",
      description: "Необязательный блок с ответами на частые вопросы родителей",
      shortLabel: "Вопросы",
    },
    review: {
      title: "Проверка",
      description: "Проверка и отправка на модерацию",
      shortLabel: "Проверка",
    },
    // Ключи нового мастера в v1-последовательности не используются, но Record требует полноты.
    about: v2StepDefWithoutKey("about"),
    services: v2StepDefWithoutKey("services"),
    schedule: v2StepDefWithoutKey("schedule"),
    terms: v2StepDefWithoutKey("terms"),
    openingHours: v2StepDefWithoutKey("schedule"),
    classSchedule: v2StepDefWithoutKey("schedule"),
    bookingMethod: v2StepDefWithoutKey("schedule"),
    classPlace: v2StepDefWithoutKey("about"),
    classGroups: v2StepDefWithoutKey("about"),
    classTeachers: v2StepDefWithoutKey("about"),
    classTerms: v2StepDefWithoutKey("terms"),
  };

  let stepKeys: OfferWizardStepKey[] = [];

  if (type === "SINGLE" || type === "REGULAR") {
    // SINGLE and REGULAR have the same step sequence
    stepKeys = [
      "type",
      "placements",
      "details",
      "photo",
      "conditions",
      "price",
      "contacts",
      "review",
    ];
  } else if (type === "CAMP") {
    // CAMP has additional steps for schedule and accommodation
    stepKeys = [
      "type",
      "placements",
      "details",
      "photo",
      "campSchedule",
      "accommodation",
      "price",
      "contacts",
      "review",
    ];
  }

  // Step 1 already assigns the primary placement. Do not ask businesses to
  // choose their catalog again. Parties need one concise format/terms step.
  if (productType) {
    const isParty = productType === "PARTY_SERVICE" || productType === "PARTY_PACKAGE";
    stepKeys = stepKeys.filter((key) =>
      isParty ? key !== "conditions" : key !== "placements",
    );
  }

  return stepKeys.map((key) => ({
    key,
    ...baseSteps[key],
  }));
}

/**
 * Get step number (1-indexed) for a given step key within a specific offer type
 * Returns null if step doesn't exist for this type
 */
export function getStepNumber(
  type: OfferWizardType | null,
  stepKey: OfferWizardStepKey,
  productType?: OfferProductType | null,
  variant: OfferWizardVariant = "v1",
): number | null {
  const steps = getStepsForOfferType(type, productType, variant);
  const index = steps.findIndex((s) => s.key === stepKey);
  return index >= 0 ? index + 1 : null;
}

/**
 * Get total number of steps for a given offer type (including review)
 */
export function getTotalStepsForType(
  type: OfferWizardType | null,
  productType?: OfferProductType | null,
  variant: OfferWizardVariant = "v1",
): number {
  return getStepsForOfferType(type, productType, variant).length;
}

/**
 * Get step definition by key for a given offer type
 */
export function getStepDefByKey(
  type: OfferWizardType | null,
  stepKey: OfferWizardStepKey,
  productType?: OfferProductType | null,
  variant: OfferWizardVariant = "v1",
): OfferWizardStepDef | null {
  const steps = getStepsForOfferType(type, productType, variant);
  return steps.find((s) => s.key === stepKey) || null;
}

/**
 * Check if a step should be shown for a given offer type
 */
export function shouldShowStep(
  type: OfferWizardType | null,
  stepKey: OfferWizardStepKey,
  productType?: OfferProductType | null,
  variant: OfferWizardVariant = "v1",
): boolean {
  return getStepNumber(type, stepKey, productType, variant) !== null;
}

/**
 * Get next step key for a given offer type and current step
 */
export function getNextStepKey(
  type: OfferWizardType | null,
  currentStepKey: OfferWizardStepKey,
  productType?: OfferProductType | null,
  variant: OfferWizardVariant = "v1",
): OfferWizardStepKey | null {
  const steps = getStepsForOfferType(type, productType, variant);
  const currentIndex = steps.findIndex((s) => s.key === currentStepKey);
  if (currentIndex >= 0 && currentIndex < steps.length - 1) {
    return steps[currentIndex + 1].key;
  }
  return null;
}

/**
 * Get previous step key for a given offer type and current step
 */
export function getPreviousStepKey(
  type: OfferWizardType | null,
  currentStepKey: OfferWizardStepKey,
  productType?: OfferProductType | null,
  variant: OfferWizardVariant = "v1",
): OfferWizardStepKey | null {
  const steps = getStepsForOfferType(type, productType, variant);
  const currentIndex = steps.findIndex((s) => s.key === currentStepKey);
  if (currentIndex > 0) {
    return steps[currentIndex - 1].key;
  }
  return null;
}

/**
 * Check if step is complete based on form data
 */
export function isStepComplete(
  stepKey: OfferWizardStepKey,
  data: OfferFormData,
  variant: OfferWizardVariant = "v1",
): boolean {
  if (variant === "v2" && offerIsClass(data.productType)) return getMissingFieldsForStep(stepKey, data, variant).length === 0;
  if (isV2CompositeStepKey(stepKey)) {
    return getV2StepMembers(stepKey, data).every((member) => isStepComplete(member, data, variant));
  }

  const detailedDescriptionLength = getRichTextLength(data.description || "");

  switch (stepKey) {
    case "type":
      // Новый мастер: категория обязательна (хотя бы одна).
      return (
        !!data.offerWizardType &&
        !!data.productType &&
        (variant !== "v2" || (data.productType === "ONE_TIME_ACTIVITY" || data.productType === "REGULAR_ACTIVITY") || data.categoryIds.length > 0)
      );

    case "placements":
      if (data.requestedPlacements.length === 0) return false;
      // PARTY_SERVICE: category + format only — duration/included/program/note moved to "conditions" (Phase 3c relayout).
      if (data.productType === "PARTY_SERVICE") {
        return Boolean(
          data.partyCategory &&
          (data.birthdayDetails.locationType || !getPartyFieldRules(data.productType, data.partyCategory).askLocation) &&
          (data.birthdayDetails.included.trim() || data.birthdayDetails.program.trim()),
        );
      }
      // PARTY_PACKAGE: format + duration/included/program/note are filled here (no "conditions" sub-form for it).
      if (data.productType === "PARTY_PACKAGE") {
        return Boolean(
          data.birthdayDetails.locationType &&
            (data.birthdayDetails.included.trim() || data.birthdayDetails.program.trim()),
        );
      }
      // Plain "Организовать праздник" checkbox on other product types has no extra fields.
      return true;

    case "details":
      if (data.offerWizardType === "CAMP") {
        return (
          data.title.trim().length >= 3 &&
          data.shortDescription.trim().length >= 10 &&
          data.shortDescription.length <= 120 &&
          detailedDescriptionLength >= 20 &&
          !!data.campProgramType
        );
      }
      return (
        data.title.trim().length >= 3 &&
        data.shortDescription.trim().length >= 10 &&
        data.shortDescription.length <= 120 &&
        detailedDescriptionLength >= 20 &&
        (variant !== "v2" || !(data.productType === "ONE_TIME_ACTIVITY" || data.productType === "REGULAR_ACTIVITY") || data.categoryIds.length > 0)
      );

    case "photo":
      return !!data.coverImage;

    case "conditions":
      // For SINGLE/REGULAR
      if (
        data.productType === "ONE_TIME_ACTIVITY" ||
        data.productType === "REGULAR_ACTIVITY"
      ) {
        return !!data.classDuration.trim();
      }
      // PARTY_SERVICE: included/program moved here from "placements" (Phase 3c relayout).
      if (data.productType === "PARTY_SERVICE") {
        return Boolean(
          data.birthdayDetails.included.trim() || data.birthdayDetails.program.trim(),
        );
      }
      return true;

    case "campSchedule":
      // For CAMP
      if (data.offerWizardType === "CAMP") {
        const dated = data.campSessions.filter((s) => s.dateFrom && s.dateTo);
        if (dated.length === 0) return false;
        if (dated.some((s) => s.dateFrom && s.dateTo && s.dateFrom > s.dateTo)) return false;
        // Новый мастер: у каждой смены есть название, даты и цена.
        if (variant === "v2") {
          return data.campSessions.every((session) => getCampShiftMissingFields(session).length === 0);
        }
        return true;
      }
      return true;

    case "accommodation":
      if (data.offerWizardType !== "CAMP") return true;
      if (!showCampLodgingFormFields(data)) return true;
      return Boolean(
        data.accommodationType &&
        data.accommodationAddress?.trim(),
      );

    case "price":
      {
        const hasValidPricing =
          data.productType === "REGULAR_ACTIVITY"
            ? data.schedule.classSchedule.groups.some((g) => (g.tariffs ?? []).some((t) => t.title.trim() && t.price.trim()))
            : data.offerWizardType === "CAMP"
            ? true
            : !!data.pricingMode &&
              (data.pricingMode === "single"
                ? !!data.singlePrice.trim()
                : data.pricingOptions.length > 0 &&
                  data.pricingOptions.every((opt) => opt.title.trim() && opt.price.trim()));

        if (!hasValidPricing) return false;

        // Новый мастер: способ записи выбирается на шаге «Расписание».
        if (variant === "v2") return true;

        if (data.offerWizardType === "CAMP" && (
          data.ctaType !== "отправить_заявку" || data.publicationAccess?.method !== "prebooking"
        )) return false;

        if (data.publicationAccess) {
          return validatePublicationAccess(data.publicationAccess).valid;
        }

        if (!data.ctaType) return false;
        if (data.ctaType === "записаться" || data.ctaType === "отправить_заявку") {
          return !!(data.ctaPhone && data.ctaPhone.trim());
        }
        if (data.ctaType === "перейти_на_сайт" || data.ctaType === "купить_билет") {
          return !!(data.ctaLink && data.ctaLink.trim());
        }
        if (data.ctaType === "забронировать") {
          const booking = data.bookingSettings;
          if (!booking.mode) return false;
          if (booking.mode === "request") {
            return !!(
              booking.selectionType &&
              booking.availableDaysAhead &&
              booking.availableDaysAhead > 0 &&
              booking.capacityPerUnit &&
              booking.capacityPerUnit > 0
            );
          }
          if (booking.mode === "slot") {
            const hasValidSchedule = booking.weeklyAvailability.some(
              (day) => day.enabled && day.startTime && day.endTime
            );
            return !!(
              booking.availableDaysAhead &&
              booking.availableDaysAhead > 0 &&
              booking.slotDurationMinutes &&
              booking.slotDurationMinutes >= 15 &&
              booking.capacityPerUnit &&
              booking.capacityPerUnit > 0 &&
              hasValidSchedule
            );
          }
          if (booking.mode === "external") {
            return !!(booking.externalUrl && booking.externalUrl.trim());
          }
        }
        return true;
      }

    case "contacts":
      return isOfferContactsComplete(data);

    case "openingHours":
      return !getScheduleMissingFields(data.schedule, data.productType).includes("Дни работы");

    case "classSchedule":
      return getClassScheduleMissingFields(data.schedule.classSchedule, data.productType, data.classDuration).length === 0;

    case "bookingMethod":
      return !getScheduleMissingFields(data.schedule, data.productType).some(
        (field) => field === "Способ записи" || field === "Ссылка для записи",
      );

    case "faq":
      return true;

    case "review":
      // Review step is complete when all previous steps are complete
      return true;

    default:
      return false;
  }
}

/**
 * Get missing fields for a step
 */
export function getMissingFieldsForStep(
  stepKey: OfferWizardStepKey,
  data: OfferFormData,
  variant: OfferWizardVariant = "v1",
): string[] {
  if (variant === "v2" && offerIsClass(data.productType)) {
    return getClassChecks(data).filter((check) => check.step === stepKey && !check.ok).map((check) => check.label);
  }
  if (isV2CompositeStepKey(stepKey)) {
    return getV2StepMembers(stepKey, data).flatMap((member) => getMissingFieldsForStep(member, data, variant));
  }

  const missing: string[] = [];
  const detailedDescriptionLength = getRichTextLength(data.description || "");

  switch (stepKey) {
    case "type":
      if (!data.productType) missing.push("Формат предложения");
      else if (variant === "v2" && !(data.productType === "ONE_TIME_ACTIVITY" || data.productType === "REGULAR_ACTIVITY") && data.categoryIds.length === 0) missing.push("Категория");
      break;

    case "placements":
      if (data.requestedPlacements.length === 0) {
        missing.push("Хотя бы один сценарий размещения");
      }
      // PARTY_SERVICE: category + format only — duration/included/program/note moved to "conditions" (Phase 3c relayout).
      if (data.productType === "PARTY_SERVICE") {
        if (!data.partyCategory) missing.push("Категория услуги");
        if (!data.birthdayDetails.locationType && getPartyFieldRules(data.productType, data.partyCategory).askLocation) {
          missing.push(data.partyCategory === "CAKE" || data.partyCategory === "FOOD" ? "Как получить заказ" : "Где проходит");
        }
        if (!data.birthdayDetails.included.trim() && !data.birthdayDetails.program.trim()) {
          missing.push("Что входит");
        }
        break;
      }
      // PARTY_PACKAGE: format + duration/included/program/note are filled here (no "conditions" sub-form for it).
      if (data.productType === "PARTY_PACKAGE") {
        if (!data.birthdayDetails.locationType) missing.push("Формат проведения");
        if (
          !data.birthdayDetails.included.trim() &&
          !data.birthdayDetails.program.trim()
        ) {
          missing.push("Что входит или описание программы");
        }
      }
      break;

    case "details":
      if (variant === "v2" && (data.productType === "ONE_TIME_ACTIVITY" || data.productType === "REGULAR_ACTIVITY") && data.categoryIds.length === 0) missing.push("Раздел занятий");
      if (!data.title || data.title.trim().length < 3) missing.push("Название");
      if (
        !data.shortDescription ||
        data.shortDescription.trim().length < 10 ||
        data.shortDescription.length > 120
      )
        missing.push("Краткое описание");
      if (detailedDescriptionLength < 20) missing.push("Подробное описание");
      if (data.offerWizardType === "CAMP" && !data.campProgramType) {
        missing.push("Тип программы лагеря");
      }
      break;

    case "photo":
      if (!data.coverImage) missing.push(usesPartyStrictMedia(data.productType) ? "Обложка предложения" : "Фото предложения");
      break;

    case "conditions":
      if (
        data.productType === "ONE_TIME_ACTIVITY" ||
        data.productType === "REGULAR_ACTIVITY"
      ) {
        if (!data.classDuration.trim()) missing.push("Продолжительность занятия");
        // Trial, course and subscription are group tariffs, not exclusive class types.
      }
      // PARTY_SERVICE: included/program moved here from "placements" (Phase 3c relayout).
      if (
        data.productType === "PARTY_SERVICE" &&
        !data.birthdayDetails.included.trim() &&
        !data.birthdayDetails.program.trim()
      ) {
        missing.push("Что входит или описание программы");
      }
      break;

    case "campSchedule":
      if (data.offerWizardType === "CAMP") {
        const dated = data.campSessions.filter((s) => s.dateFrom && s.dateTo);
        if (dated.length === 0) {
          missing.push("Смены с датами");
        } else if (
          dated.some((s) => s.dateFrom && s.dateTo && s.dateFrom > s.dateTo)
        ) {
          missing.push("Корректный интервал дат смены");
        }
        if (variant === "v2") {
          data.campSessions.forEach((session, index) => {
            for (const field of getCampShiftMissingFields(session)) missing.push(`Смена ${index + 1}: ${field}`);
          });
        }
      }
      break;

    case "accommodation":
      if (data.offerWizardType === "CAMP" && showCampLodgingFormFields(data)) {
        if (!data.accommodationType) missing.push("Тип размещения");
        if (!data.accommodationAddress?.trim()) missing.push("Адрес проживания");
      }
      break;

    case "contacts":
      if (!data.placeId && !classMayOmitPlace(data)) missing.push("Место для предложения");
      break;

    case "openingHours":
      missing.push(...getScheduleMissingFields(data.schedule, data.productType).filter((field) => field === "Дни работы"));
      break;

    case "classSchedule":
      missing.push(
        ...getClassScheduleMissingFields(data.schedule.classSchedule, data.productType, data.classDuration),
      );
      break;

    case "bookingMethod":
      missing.push(
        ...getScheduleMissingFields(data.schedule, data.productType).filter((field) => field !== "Дни работы"),
      );
      break;

    case "price":
      if (data.productType === "REGULAR_ACTIVITY") {
        if (!data.schedule.classSchedule.groups.some((g) => (g.tariffs ?? []).some((t) => t.title.trim() && t.price.trim()))) missing.push("Тариф группы");
      } else if (data.offerWizardType !== "CAMP") {
        if (!data.pricingMode) {
          missing.push("Режим ценообразования");
        } else if (data.pricingMode === "single" && !data.singlePrice.trim()) {
          missing.push("Цена");
        } else if (data.pricingMode === "multiple" && data.pricingOptions.length === 0) {
          missing.push("Варианты цен");
        }
      }
      if (variant === "v2") {
        // способ записи — на шаге «Расписание»
      } else if (data.offerWizardType === "CAMP" && (
        data.ctaType !== "отправить_заявку" || data.publicationAccess?.method !== "prebooking"
      )) {
        missing.push("Для лагеря выберите «Отправить заявку»");
      } else if (data.publicationAccess) {
        const validation = validatePublicationAccess(data.publicationAccess);
        missing.push(...Object.values(validation.errors));
      } else if (!data.ctaType) {
        missing.push("Тип действия");
      } else {
        if (
          (data.ctaType === "записаться" || data.ctaType === "отправить_заявку") &&
          !data.ctaPhone
        ) {
          missing.push("Телефон для связи");
        }
        if (
          (data.ctaType === "перейти_на_сайт" || data.ctaType === "купить_билет") &&
          !data.ctaLink
        ) {
          missing.push("Ссылка");
        }
      }
      break;
  }

  return missing;
}
