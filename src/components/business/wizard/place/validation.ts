import { AgePolicy } from "@prisma/client";
import type { PlaceFormData, StepValidation } from "./types";
import { getPlaceWizardTotalSteps, getStepKey } from "./config";
import { isValidAgeKey } from "@/lib/config/ages";
import { pickReadableAddress } from "@/lib/place/placeAddressLabel";
import { isPlaceAgeSelectionComplete } from "./isPlaceAgeChipActive";

export function validateStep1(data: PlaceFormData): StepValidation {
  const errors: string[] = [];

  if (!data.title || data.title.trim().length === 0) errors.push("Название обязательно");
  if (!data.category) errors.push("Категория обязательна");
  if (!data.primaryCategoryId) errors.push("Выберите основную категорию");
  if (!data.subcategoryIds || data.subcategoryIds.length === 0) {
    errors.push("Выберите хотя бы одну подкатегорию");
  }
  if (data.subcategoryIds && data.subcategoryIds.length > 3) {
    errors.push("Можно выбрать не больше 3 подкатегорий");
  }
  if (!data.shortDesc || data.shortDesc.trim().length === 0) {
    errors.push("Краткое описание обязательно");
  }
  if (!data.description || data.description.trim().length === 0) {
    errors.push("Полное описание обязательно");
  }

  if (!isPlaceAgeSelectionComplete({ agePolicy: data.agePolicy, ageTags: data.ageTags })) {
    if (data.agePolicy === AgePolicy.UNKNOWN) {
      errors.push("Выберите возраст");
    } else if (data.agePolicy === AgePolicy.SPECIFIC && data.ageTags.length === 0) {
      errors.push("Выберите хотя бы один возраст");
    } else {
      errors.push("Проверьте возрастные ограничения");
    }
  }
  if (data.ageTags && data.ageTags.length > 0) {
    const unknownAgeTags = data.ageTags.filter((tag) => !isValidAgeKey(tag));
    if (unknownAgeTags.length > 0) {
      errors.push(`Неизвестные значения возраста: ${unknownAgeTags.join(", ")}`);
    }
  }
  if (!data.visitFormats || data.visitFormats.length === 0) {
    errors.push("Выберите хотя бы один формат посещения");
  }

  return { isValid: errors.length === 0, isComplete: errors.length === 0, errors };
}

export function validateStep2(data: PlaceFormData): StepValidation {
  const errors: string[] = [];

  // The single source of truth for the location step: review, submit and the step config.
  if (!pickReadableAddress(data.formattedAddr, data.customAddress)) {
    errors.push("Укажите адрес");
  }
  if (
    data.lat === null || !Number.isFinite(data.lat) || Math.abs(data.lat) > 90 ||
    data.lng === null || !Number.isFinite(data.lng) || Math.abs(data.lng) > 180
  ) {
    errors.push("Укажите местоположение на карте");
  }

  return { isValid: errors.length === 0, isComplete: errors.length === 0, errors };
}

export function validateStep3(data: PlaceFormData): StepValidation {
  const hasAnyContact = !!(
    data.phone ||
    data.phone2 ||
    data.phone3 ||
    data.website ||
    data.instagramHandle
  );

  return {
    isValid: true,
    isComplete: hasAnyContact,
    errors: [],
  };
}

export function validateStep4(data: PlaceFormData): StepValidation {
  const errors: string[] = [];
  const hasLogo =
    !!data.logoImageId ||
    data.images.some((img) => img.kind === "LOGO" && !!img.url?.trim());
  const hasGalleryImages = data.images.length > 0;

  if (!hasLogo && !hasGalleryImages) {
    errors.push("Добавьте хотя бы одно фото (логотип или галерею)");
  }

  return { isValid: errors.length === 0, isComplete: errors.length === 0, errors };
}

export function validateStep5(data: PlaceFormData): StepValidation {
  const hasOpeningHours = !!data.openingHoursData && (
    data.openingHoursData.mode === "ALWAYS_OPEN" ||
    data.openingHoursData.mode === "BY_APPOINTMENT" ||
    data.openingHoursData.mode === "TEMPORARILY_CLOSED" ||
    (data.openingHoursData.mode === "WEEKLY" &&
      data.openingHoursData.rules.some(
        (rule) => rule.isOpen && rule.intervals && rule.intervals.length > 0,
      ))
  );

  return {
    isValid: true,
    isComplete: hasOpeningHours,
    errors: [],
  };
}

export function validateStep6(data: PlaceFormData): StepValidation {
  void data;
  return {
    isValid: true,
    isComplete: true,
    errors: [],
  };
}

export function validateStep7(data: PlaceFormData): StepValidation {
  void data;
  return {
    isValid: true,
    isComplete: true,
    errors: [],
  };
}

export function validateReviewStep(data: PlaceFormData): StepValidation {
  const step1 = validateStep1(data);
  const step2 = validateStep2(data);
  const step4 = validateStep4(data);
  const allRequiredComplete = step1.isComplete && step2.isComplete && step4.isComplete;

  return {
    isValid: allRequiredComplete,
    isComplete: allRequiredComplete,
    errors: allRequiredComplete ? [] : ["Заполните все обязательные шаги"],
  };
}

export function validateStep(
  step: number,
  data: PlaceFormData,
  ctaStepEnabled = false,
): StepValidation {
  switch (getStepKey(step, ctaStepEnabled)) {
    case "profile":
      return validateStep1(data);
    case "location":
      return validateStep2(data);
    case "contacts":
      return validateStep3(data);
    case "photos":
      return validateStep4(data);
    case "openingHours":
      return validateStep5(data);
    case "cta":
      return validateStep6(data);
    case "faq":
      return validateStep7(data);
    case "review":
      return validateReviewStep(data);
    default:
      return { isValid: false, isComplete: false, errors: ["Invalid step"] };
  }
}

export function isStepComplete(
  step: number,
  data: PlaceFormData,
  ctaStepEnabled = false,
): boolean {
  return validateStep(step, data, ctaStepEnabled).isComplete;
}

export function validateForSubmit(data: PlaceFormData): StepValidation {
  const step1 = validateStep1(data);
  const step2 = validateStep2(data);
  const step4 = validateStep4(data);
  const allErrors = [...step1.errors, ...step2.errors, ...step4.errors];

  return {
    isValid: allErrors.length === 0,
    isComplete: allErrors.length === 0,
    errors: allErrors,
  };
}

export function canGoToNextStep(
  currentStep: number,
  data: PlaceFormData,
  ctaStepEnabled = false,
): boolean {
  void data;
  return currentStep < getPlaceWizardTotalSteps(ctaStepEnabled);
}

export function canGoToPrevStep(currentStep: number): boolean {
  return currentStep > 1;
}

export function canGoToStep(
  targetStep: number,
  currentStep: number,
  data: PlaceFormData,
  ctaStepEnabled = false,
): boolean {
  void currentStep;
  void data;
  return targetStep >= 1 && targetStep <= getPlaceWizardTotalSteps(ctaStepEnabled);
}
