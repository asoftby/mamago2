// Offer Wizard Validation
// Inherits Event Wizard architecture 1-to-1

import { classMayOmitPlace } from "./classOfferForm";
import type { OfferFormData, OfferWizardVariant } from "./types";
import { getStepsForOfferType, getV2StepMembers } from "./offerWizardSteps.config";
import { getScheduleMissingFields } from "@/lib/offers/offerSchedule";
import { getClassScheduleMissingFields, offerIsClass } from "@/lib/offers/offerClassSchedule";
import { getClassChecks } from "./classOfferForm";
import { validatePublicationAccess } from "@/features/publication-access";
import { showCampLodgingFormFields } from "./campOfferModel";
import { isOfferContactsComplete, isValidPhone, isValidUrl } from "./contacts";
import { getRichTextLength } from "@/lib/richtext/utils";
import { getPartyFieldRules } from "@/lib/offers/partyCategoryFields";
import { MONEY_FORMAT_ERROR } from "@/lib/money/parseMoney";
import { getPartyMoneyFieldErrors } from "@/lib/offers/partyOfferMoney";
import { PARTY_COVER_REQUIRED_ERROR, usesPartyStrictMedia } from "@/lib/offers/partyOfferMedia";

export interface ValidationResult {
  isValid: boolean;
  isComplete: boolean;
  errors: string[];
  warnings: string[];
}

/**
 * Validate for draft save (soft validation)
 */
export function validateForDraft(data: OfferFormData): ValidationResult {
  const errors: string[] = [];
  
  if (!data.productType && !data.offerKind) {
    errors.push("Выберите формат предложения");
  }
  
  if (!data.title || data.title.trim().length === 0) {
    errors.push("Укажите название предложения");
  }
  
  return {
    isValid: errors.length === 0,
    isComplete: errors.length === 0,
    errors,
    warnings: [],
  };
}

/**
 * Draft save of a party offer: a malformed amount is never saved (empty is fine).
 * Returns the field error text or null.
 */
export function getPartyDraftMoneyError(data: OfferFormData): string | null {
  return Object.keys(getPartyMoneyFieldErrors(data, { requireMain: false })).length > 0
    ? MONEY_FORMAT_ERROR
    : null;
}

/**
 * Validate a specific step
 */
export function validateStep(step: number, data: OfferFormData): ValidationResult {
  switch (step) {
    case 1:
      return validateStep1(data);
    case 2:
      return validatePlacementsStep(data);
    case 3:
      return validateStep2(data);
    case 4:
      return validateStep3(data);
    case 5:
      return data.offerWizardType === "CAMP"
        ? validateCampScheduleStep(data)
        : validateStep4(data);
    case 6:
      return data.offerWizardType === "CAMP"
        ? validateAccommodationStep(data)
        : validateStep5(data);
    case 7:
      return data.offerWizardType === "CAMP"
        ? validateStep5(data)
        : validateStep6(data);
    case 8:
      return data.offerWizardType === "CAMP"
        ? validateStep6(data)
        : { isValid: true, isComplete: true, errors: [], warnings: [] };
    default:
      return { isValid: true, isComplete: true, errors: [], warnings: [] };
  }
}

/**
 * Step 1: Offer Type
 */
function validateStep1(data: OfferFormData): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!data.productType) {
    errors.push("Выберите формат предложения");
  }

  const isComplete = Boolean(
    data.productType && data.offerWizardType
  );

  return {
    isValid: errors.length === 0,
    isComplete,
    errors,
    warnings,
  };
}

function validatePlacementsStep(data: OfferFormData): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (data.requestedPlacements.length === 0) {
    errors.push("Выберите хотя бы один сценарий размещения");
  }

  // PARTY_SERVICE/PARTY_PACKAGE persist birthdayDetails (locationType/duration/
  // included/program/note) via real Offer columns + details JSON. The plain
  // "Организовать праздник" checkbox on other product types has no extra
  // fields to fill, so no extra requirements apply there.
  if (data.productType === "PARTY_SERVICE" || data.productType === "PARTY_PACKAGE") {
    if (!data.birthdayDetails.locationType && getPartyFieldRules(data.productType, data.partyCategory).askLocation) {
      errors.push("Укажите, где проходит праздник");
    }
    if (data.productType === "PARTY_SERVICE" && !data.partyCategory) {
      errors.push("Выберите вид услуги");
    }
    if (!data.birthdayDetails.included.trim() && !data.birthdayDetails.program.trim()) {
      errors.push("Укажите, что входит в предложение");
    }
  }

  return {
    isValid: errors.length === 0,
    isComplete: errors.length === 0,
    errors,
    warnings,
  };
}

/**
 * Step 2: Public Information
 */
function validateStep2(data: OfferFormData): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];


  if (data.offerWizardType === "CAMP") {
    if (!data.campProgramType) {
      errors.push("Выберите тип программы лагеря");
    }
  }

  if (!data.title || data.title.trim().length < 3) {
    errors.push("Название должно содержать минимум 3 символа");
  }

  if (!data.shortDescription || data.shortDescription.trim().length < 10) {
    errors.push("Краткое описание должно содержать минимум 10 символов");
  }

  if (data.shortDescription && data.shortDescription.length > 120) {
    errors.push("Краткое описание не должно превышать 120 символов");
  }

  if (getRichTextLength(data.description || "") < 20) {
    errors.push("Подробное описание должно содержать минимум 20 символов");
  }

  if (data.ageGroups.length === 0) {
    warnings.push("Рекомендуется указать возрастные группы");
  }

  // Discovery signals are optional enrichment: their absence cannot block a
  // business from publishing a clear, complete offer.

  const campProgramOk =
    data.offerWizardType !== "CAMP" || Boolean(data.campProgramType);

  const isComplete = Boolean(
    campProgramOk &&
    data.title.trim().length >= 3 &&
    data.shortDescription.trim().length >= 10 &&
    data.shortDescription.length <= 120 &&
    getRichTextLength(data.description || "") >= 20
  );

  return {
    isValid: errors.length === 0,
    isComplete,
    errors,
    warnings,
  };
}

/**
 * Step 3: Media
 */
function validateStep3(data: OfferFormData): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!data.coverImage) {
    // Party offers name exactly what is missing (spec 9.1); other offers keep their copy.
    errors.push(usesPartyStrictMedia(data.productType) ? PARTY_COVER_REQUIRED_ERROR : "Добавьте хотя бы одно фото");
  }

  if (data.gallery.length === 0) {
    warnings.push("Рекомендуется добавить ещё фотографии");
  }

  const isComplete = !!data.coverImage;

  return {
    isValid: errors.length === 0,
    isComplete,
    errors,
    warnings,
  };
}

/**
 * Step 4: Format and Conditions
 */
function validateStep4(data: OfferFormData): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!data.productType) {
    errors.push("Сначала выберите тип предложения");
    return { isValid: false, isComplete: false, errors, warnings };
  }

  if (
    data.productType === "ONE_TIME_ACTIVITY" ||
    data.productType === "REGULAR_ACTIVITY"
  ) {
    if (!data.classDuration || data.classDuration.trim().length === 0) {
      errors.push("Укажите продолжительность занятия");
    }
  }

  const isComplete = Boolean(
    data.productType === "ONE_TIME_ACTIVITY" ||
    data.productType === "REGULAR_ACTIVITY"
      ? data.classDuration.trim()
      : true
  );

  return {
    isValid: errors.length === 0,
    isComplete,
    errors,
    warnings,
  };
}

/**
 * Step 5: Pricing and participation
 */
function validateStep5(data: OfferFormData, requireLegacyAction = true): ValidationResult {
  const pricingErrors: string[] = [];
  const participationErrors: string[] = [];
  const warnings: string[] = [];
  const isCampOffer = data.offerWizardType === "CAMP";
  const isRegularClass = data.productType === "REGULAR_ACTIVITY";
  const nonNumericPackagePrice = data.productType === "PARTY_PACKAGE" && ["ON_REQUEST", "FREE"].includes(data.partyPriceMode ?? "");
  const groupTariffs = data.schedule.classSchedule.groups.flatMap((group) => group.tariffs ?? []);
  if (isRegularClass && groupTariffs.length === 0) {
    pricingErrors.push("Добавьте хотя бы один тариф в расписание группы");
  }
  if (isRegularClass && groupTariffs.some((t) => !t.title.trim() || !t.price.trim() || !Number.isFinite(Number(t.price.replace(",", "."))) || Number(t.price.replace(",", ".")) < 0)) {
    pricingErrors.push("Проверьте название и стоимость тарифов групп");
  }

  if (!isCampOffer && !isRegularClass && !data.pricingMode) {
    pricingErrors.push("Выберите режим ценообразования");
  }

  if (!isCampOffer && !isRegularClass && !nonNumericPackagePrice && data.pricingMode === "single") {
    if (!data.singlePrice || data.singlePrice.trim().length === 0) {
      pricingErrors.push("Укажите цену");
    }
  }

  if (!isCampOffer && !isRegularClass && data.pricingMode === "multiple") {
    if (data.pricingOptions.length === 0) {
      pricingErrors.push("Добавьте хотя бы один вариант цены");
    } else {
      data.pricingOptions.forEach((option, index) => {
        if (!option.title || option.title.trim().length === 0) {
          pricingErrors.push(`Вариант ${index + 1}: укажите название`);
        }
        if (!option.price || option.price.trim().length === 0) {
          pricingErrors.push(`Вариант ${index + 1}: укажите цену`);
        }
      });
    }
  }

  // Party offers: one strict money contract shared with the API (src/lib/offers/partyOfferMoney).
  const partyMoneyErrors = getPartyMoneyFieldErrors(data, { requireMain: false });
  if (Object.keys(partyMoneyErrors).length > 0) {
    pricingErrors.push(MONEY_FORMAT_ERROR);
  }

  if (isCampOffer && requireLegacyAction && (
    data.ctaType !== "отправить_заявку" || data.publicationAccess?.method !== "prebooking"
  )) {
    participationErrors.push("Для лагеря выберите «Отправить заявку»");
  }

  if (!requireLegacyAction) {
    // В v2 запись валидируется отдельно на шаге «Расписание».
  } else if (data.publicationAccess) {
    const result = validatePublicationAccess(data.publicationAccess);
    participationErrors.push(...Object.values(result.errors));
  } else if (!data.ctaType) {
    participationErrors.push("Выберите тип действия");
  } else {
    if (data.ctaType === "записаться" || data.ctaType === "отправить_заявку") {
      if (!data.ctaPhone || data.ctaPhone.trim().length === 0) {
        participationErrors.push("Укажите телефон для связи");
      } else if (!isValidPhone(data.ctaPhone)) {
        participationErrors.push("Некорректный номер телефона");
      }
    }

    if (data.ctaType === "перейти_на_сайт" || data.ctaType === "купить_билет") {
      if (!data.ctaLink || data.ctaLink.trim().length === 0) {
        participationErrors.push("Укажите ссылку");
      } else if (!isValidUrl(data.ctaLink)) {
        participationErrors.push("Некорректная ссылка");
      }
    }

    if (data.ctaType === "забронировать" && !validateBookingSettings(data.bookingSettings)) {
      participationErrors.push("Заполните настройки бронирования");
    }
  }

  const isComplete = Boolean(
    Object.keys(partyMoneyErrors).length === 0 &&
    (isCampOffer ||
      (isRegularClass && pricingErrors.length === 0) ||
      (data.pricingMode &&
        ((data.pricingMode === "single" && (nonNumericPackagePrice || data.singlePrice.trim())) ||
         (data.pricingMode === "multiple" && data.pricingOptions.length > 0 &&
          data.pricingOptions.every(opt => opt.title.trim() && opt.price.trim()))))) &&
    (!requireLegacyAction || (
      (!isCampOffer || (
        data.ctaType === "отправить_заявку" && data.publicationAccess?.method === "prebooking"
      )) && (data.publicationAccess
        ? validatePublicationAccess(data.publicationAccess).valid
        : Boolean(data.ctaType))))
  );

  return {
    isValid: pricingErrors.length === 0 && participationErrors.length === 0,
    isComplete,
    errors: [...pricingErrors, ...participationErrors],
    warnings,
  };
}

/**
 * Step 6: Contacts (optional step)
 */
function validateStep6(data: OfferFormData): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const isComplete = isOfferContactsComplete(data);

  if (!data.placeId && data.contactSource !== "place" && !classMayOmitPlace(data)) {
    errors.push("Выберите место для предложения");
  }

  if (data.contactSource === "place") {
    if (!data.placeId) {
      errors.push("Выберите место для контактов или переключитесь на ручной ввод");
    }
    return {
      isValid: errors.length === 0,
      isComplete,
      errors,
      warnings,
    };
  }

  if (data.phone && !isValidPhone(data.phone)) {
    errors.push("Некорректный номер телефона");
  }

  if (data.website && !isValidUrl(data.website)) {
    errors.push("Некорректная ссылка на сайт");
  }

  // Validate social links
  data.socialLinks.forEach((link, index) => {
    if (!link.url || link.url.trim().length === 0) {
      errors.push(`Соцсеть ${index + 1}: не указана ссылка`);
    } else if (!isValidUrl(link.url)) {
      errors.push(`Соцсеть ${index + 1}: некорректная ссылка`);
    }
  });

  return {
    isValid: errors.length === 0,
    isComplete,
    errors,
    warnings,
  };
}

/**
 * Step 4 (camp): Смены и расписание
 */
function validateCampScheduleStep(data: OfferFormData): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (data.offerWizardType !== "CAMP") {
    return {
      isValid: true,
      isComplete: true,
      errors,
      warnings,
    };
  }

  const dated = data.campSessions.filter((session) => session.dateFrom && session.dateTo);
  if (dated.length === 0) {
    errors.push("Добавьте хотя бы одну смену с датами");
  }

  for (const session of dated) {
    if (session.dateFrom && session.dateTo && session.dateFrom > session.dateTo) {
      errors.push("Дата окончания смены не может быть раньше даты начала");
      break;
    }
  }

  const dateOrderOk = !dated.some(
    (s) => s.dateFrom && s.dateTo && s.dateFrom > s.dateTo,
  );
  const isComplete = dated.length > 0 && dateOrderOk;

  return {
    isValid: errors.length === 0,
    isComplete,
    errors,
    warnings,
  };
}

function validateAccommodationStep(data: OfferFormData): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (data.offerWizardType !== "CAMP") {
    return { isValid: true, isComplete: true, errors, warnings };
  }

  if (!showCampLodgingFormFields(data)) {
    return { isValid: true, isComplete: true, errors, warnings };
  }

  if (!data.accommodationType) {
    errors.push("Укажите тип размещения");
  }
  if (!data.accommodationAddress?.trim()) {
    errors.push("Укажите адрес проживания");
  }

  const isComplete = errors.length === 0;
  return { isValid: isComplete, isComplete, errors, warnings };
}

/**
 * Validate booking settings completeness
 */
function validateBookingSettings(booking: OfferFormData["bookingSettings"]): boolean {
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
    const hasValidSchedule = booking.weeklyAvailability.some(day => 
      day.enabled && day.startTime && day.endTime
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
    return !!(booking.externalUrl && isValidUrl(booking.externalUrl));
  }
  
  return false;
}

/** Занятия: единый список обязательных полей плюс правила расписания, которые проверит сервер. */
function validateClassForSubmit(data: OfferFormData): ValidationResult {
  const missing = getClassChecks(data).filter((check) => !check.ok).map((check) => check.label);
  const errors = missing.length > 0
    ? missing.map((label) => `Не заполнено: ${label}`)
    : getClassScheduleMissingFields(data.schedule.classSchedule, data.productType, data.classDuration);
  return { isValid: errors.length === 0, isComplete: errors.length === 0, errors, warnings: [] };
}

/**
 * Final validation for submit (strict)
 */
export function validateForSubmit(
  data: OfferFormData,
  variant: OfferWizardVariant = "v1",
): ValidationResult {
  if (variant === "v2" && offerIsClass(data.productType)) return validateClassForSubmit(data);
  const allErrors: string[] = [];
  const allWarnings: string[] = [];
  const steps = getStepsForOfferType(data.offerWizardType, data.productType, variant).filter(
    (step) => step.key !== "review",
  );

  for (const step of steps) {
    const members = variant === "v2" ? (getV2StepMembers(step.key, data).length
      ? getV2StepMembers(step.key, data) : [step.key]) : [step.key];
    for (const member of members) {
    let result: ValidationResult;

    switch (member) {
      case "type":
        result = validateStep1(data);
        break;
      case "details":
        result = validateStep2(data);
        break;
      case "placements":
        result = validatePlacementsStep(data);
        break;
      case "photo":
        result = validateStep3(data);
        break;
      case "conditions":
        result = validateStep4(data);
        break;
      case "campSchedule":
        result = validateCampScheduleStep(data);
        break;
      case "accommodation":
        result = validateAccommodationStep(data);
        break;
      case "price":
        result = validateStep5(data, variant !== "v2");
        break;
      case "classSchedule": {
        const missing = getClassScheduleMissingFields(data.schedule.classSchedule, data.productType, data.classDuration);
        result = { isValid: missing.length === 0, isComplete: missing.length === 0, errors: missing, warnings: [] };
        break;
      }
      case "openingHours":
      case "bookingMethod": {
        const missing = getScheduleMissingFields(data.schedule, data.productType).filter((field) =>
          member === "openingHours" ? field === "Дни работы" : field !== "Дни работы",
        );
        result = { isValid: missing.length === 0, isComplete: missing.length === 0, errors: missing, warnings: [] };
        break;
      }
      case "contacts":
        result = validateStep6(data);
        break;
      default:
        result = { isValid: true, isComplete: true, errors: [], warnings: [] };
    }

    if (!result.isComplete) {
      allErrors.push(`Шаг "${step.title}": не заполнены обязательные поля`);
    }

    allErrors.push(...result.errors);
    allWarnings.push(...result.warnings);
    }
  }

  // Новый мастер: категория обязательна (хотя бы одна).
  if (variant === "v2" && data.productType && data.categoryIds.length === 0) {
    allErrors.push("Выберите хотя бы одну категорию");
  }

  return {
    isValid: allErrors.length === 0,
    isComplete: allErrors.length === 0,
    errors: allErrors,
    warnings: allWarnings,
  };
}
