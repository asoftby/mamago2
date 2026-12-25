// Offer Wizard Types
// Refactored for multi-type support (SINGLE, REGULAR, CAMP)

import type { PartyCategory, PartyOccasion } from "@prisma/client";
import type { PublicationAccess } from "@/features/publication-access";
import type { FaqItem } from "@/lib/faq/faqItems";
import type { OfferScheduleForm } from "@/lib/offers/offerSchedule";
import type { ClassConditionsForm, ClassContentForm } from "./classOfferForm";

export type { PartyCategory, PartyOccasion };

export type OfferWizardMode = "create" | "edit";

/** Offer types for wizard */
export type OfferWizardType = "SINGLE" | "REGULAR" | "CAMP";
export type OfferContactSource = "manual" | "place";
export type OfferProductType =
  | "PLACE_VISIT"
  | "ONE_TIME_ACTIVITY"
  | "REGULAR_ACTIVITY"
  | "CAMP"
  | "PARTY_SERVICE"
  | "PARTY_PACKAGE";
export type OfferPlacementKey =
  | "WHERE_TO_GO"
  | "CLASSES"
  | "CAMPS"
  | "BIRTHDAY";
export type OfferPlacementStatus = "REQUESTED" | "APPROVED" | "REJECTED";
export type BirthdayLocationType = "ON_SITE" | "OFF_SITE" | "BOTH";

/** Смена лагеря (шаг «Смены и расписание») */
export type CampSessionKind = "day" | "full_day" | "residential";

export type CampLodgingTypeKey =
  | "hotel"
  | "resort_base"
  | "camping"
  | "cottage"
  | "sanatorium"
  | "other";

export type CampMealKey = "breakfast" | "lunch" | "dinner" | "snacks";

export type PlaceAmenityKey = "parking" | "cafe" | "stroller" | "changing_table";
export type PlaceEntryModel = "free" | "paid";

export interface CampSessionEntry {
  id: string;
  /** Для будущей сортировки drag-and-drop */
  sortOrder: number;
  title: string;
  dateFrom: string | null;
  dateTo: string | null;
  timeFrom: string | null;
  timeTo: string | null;
  sessionKind: CampSessionKind;
  ageFrom: number | null;
  ageTo: number | null;
  capacity: number | null;
  spotsLeft: number | null;
  priceOverride: string;
  description: string;
  promotionDetails: string;
  /** Что входит в смену (питание, материалы, экскурсии…) — новый мастер. */
  includes: string;
  /** Локация базы смены (адрес или название базы) — новый мастер. */
  baseLocation: string;
}

/** Step keys for wizard */
export type OfferWizardStepKey =
  | "type"
  | "placements"
  | "details"
  | "photo"
  | "conditions"
  | "campSchedule"
  | "accommodation"
  | "price"
  | "contacts"
  | "faq"
  // Новый мастер: обязательная последовательность из шести шагов
  | "about"
  | "services"
  | "schedule"
  | "terms"
  // Блоки внутри составных шагов нового мастера (самостоятельными шагами не бывают)
  | "openingHours"
  | "classSchedule"
  | "bookingMethod"
  | "classPlace"
  | "classGroups"
  | "classTeachers"
  | "classTerms"
  | "review";

/** Internal compatibility for legacy step validation; rendered offer wizard always uses v2. */
export type OfferWizardVariant = "v1" | "v2";

/**
 * Complete Offer Form Data
 * Follows Event Wizard structure with offer-specific fields
 * Now supports SINGLE, REGULAR, and CAMP types
 */
export type PackageComponentFormRow = {
  id?: string;
  title: string;
  category: PartyCategory;
  removalPolicy: "REQUIRED" | "REMOVABLE_NO_REFUND" | "REMOVABLE_FIXED_CREDIT" | "REMOVABLE_QUOTE_REQUIRED" | null;
  removalCreditByn: string | null;
  isOptional?: true;
  addon?: import("@/lib/birthday/packageAddonConfiguration").PackageAddonConfiguration;
};

export interface OfferFormData {
  partyPriceMode?: "EXACT" | "FROM" | "ON_REQUEST" | "FREE" | "RANGE" | "NONE" | "UNKNOWN";
  packageComponents?: PackageComponentFormRow[];
  packageComponentsBaseline?: PackageComponentFormRow[];
  // Step 1: Offer Type
  offerWizardType: OfferWizardType | null; // SINGLE, REGULAR, or CAMP
  productType: OfferProductType | null;
  requestedPlacements: OfferPlacementKey[];
  placementStatuses: Partial<Record<OfferPlacementKey, OfferPlacementStatus>>;
  birthdayDetails: {
    locationType: BirthdayLocationType | null;
    durationMinutes: number | null;
    /** Decor: optional setup time before the party, minutes. */
    mountMinutes?: number | null;
    /** Category-specific descriptive fields (prototype «О предложении»). */
    categoryFields?: Record<string, string | string[] | number | boolean>;
    minChildren: number | null;
    maxChildren: number | null;
    included: string;
    program: string;
    note: string;
    /** Structured category coverage of a PARTY_PACKAGE; descriptive, not vendor bookings. */
    includedCategories: PartyCategory[];
    /** Direct payment to performer: deposit amount/percentage and timing. */
    prepaymentTerms: string;
    /** Cancellation/refund rules agreed between customer and performer. */
    cancellationTerms: string;
  };
  
  // Legacy fields (for backward compatibility)
  offerKind: "course" | "birthday" | "service" | null;
  durationType: "single" | "recurring" | "camp" | null;
  serviceType: "торт" | "декор" | "фотограф" | "аниматор" | "шоу" | "аквагрим" | "ведущий" | "мастер_класс_на_выезд" | "другое" | null;
  locationType: "client_location" | "place" | "remote" | null;
  intent: "куда_пойти" | "занятия" | "день_рождения" | null;
  
  // Step 2: Details / Public Information
  title: string;
  shortDescription: string; // max 120 chars
  description: string; // Rich text HTML for full description
  /** «Площадка о себе» — короткая цитата для карточки в подборках (≤140). */
  venuePitch: string;
  /** «Учтите» — ограничение/условие для карточки в подборках (≤160). */
  visitorNote: string;
  ageGroups: string[];
  agePolicy: import("@prisma/client").AgePolicy;
  
  // Camp-specific details (Step 2 for CAMP type)
  campProgramType: "городской" | "выездной" | "смешанный" | null; // Only for CAMP
  
  // Step 3: Media
  placeId: string | null;
  placeTitle: string;
  coverImage: string | null;
  gallery: string[];
  videoUrl: string | null; // New: YouTube, YouTube Shorts, Instagram Reels
  
  // Step 4: Conditions (for SINGLE/REGULAR) or Step 4: Camp Schedule (for CAMP)
  // Class fields (SINGLE/REGULAR)
  classDuration: string;
  classGroupSize: string;
  classFormat: "trial" | "course" | "subscription" | null;
  /** Занятия: формат, языки, направления, возраст групп, педагоги. */
  classContent: ClassContentForm;
  /** Занятия: свой раздел и условия для родителя. */
  classConditions: ClassConditionsForm;
  
  // Camp schedule fields (CAMP only): JSON в БД (campSessions)
  campSessions: CampSessionEntry[];
  campSessionDuration: string; // e.g., "7 дней", "2 недели"
  campStayDuration: string; // e.g., "с 9:00 до 17:00", "круглосуточно"
  campPlacesCount: number | null;
  campGroupSize: number | null;
  campDaySchedule: string; // Description of daily schedule
  campCanSelectDays: boolean; // Can select individual days
  campHasExtendedCare: boolean; // Has extended care option
  
  // PARTY_SERVICE filterable fields (Phase 3b-2); PARTY_PACKAGE shares occasions (Phase 3b-3)
  partyCategory: PartyCategory | null;
  occasions: PartyOccasion[];
  
  // Step 5 (for CAMP): Accommodation
  accommodationProvided: boolean;
  /** Ключ из CampLodgingTypeKey, в БД — accommodationType */
  accommodationType: CampLodgingTypeKey | "";
  accommodationAddress: string;
  accommodationRooms: string;
  accommodationConditions: string;
  campIncludedMeals: CampMealKey[];
  mealInfo: string; // legacy / свободный текст при необходимости
  transferInfo: string;
  whatToBring: string;
  campSafetyInfo: string;
  campMedicalInfo: string;
  
  // Step 5/6: Pricing
  pricingMode: "single" | "multiple";
  singlePrice: string;
  singleCurrency: "BYN" | "USD" | "EUR";
  priceCaption: string;
  pricingOptions: PricingOption[];
  promotionDetails: string;
  
  // Step 6/7: Contacts
  contactSource: OfferContactSource;
  phone: string;
  phoneLabel: string | null;
  phone2: string | null;
  phone2Label: string | null;
  phone3: string | null;
  phone3Label: string | null;
  website: string;
  socialLinks: SocialLink[];
  faqItems: FaqItem[];
  
  // Step 7/8: CTA and Publication
  publicationAccess: PublicationAccess | null;
  ctaType: "записаться" | "забронировать" | "купить_билет" | "отправить_заявку" | "перейти_на_сайт" | null;
  ctaPhone: string;
  ctaLink: string;
  ctaInstructions: string;

  /** Сигналы DISCOVERY домена (entityType=OFFER), опционально. */
  signalIds: string[];
  /** Привязка к чипам публичной витрины /[city]/classes. */
  classChipSlugs: string[];
  /** Категории предложения (до 3, обязательна хотя бы одна в новом мастере). */
  categoryIds: string[];
  /** Интересы ребёнка (до 5): slug из SYSTEM_INTERESTS. */
  interestSlugs: string[];
  /** Шаг «Расписание» нового мастера: способ записи, режим работы, закрытые дни. */
  schedule: OfferScheduleForm;
  
  // PLACE_VISIT type-specific details (written to Offer.details JSON)
  placeVisitDetails: {
    entryModel: PlaceEntryModel | null;
    amenities: PlaceAmenityKey[];
  };

  // Booking Settings (only for ctaType = "забронировать")
  bookingSettings: {
    mode: "request" | "slot" | "external" | null;
    selectionType: "date_only" | "date_time" | null;
    availableDaysAhead: number | null;
    capacityPerUnit: number | null;
    leadTime: string | null;
    slotDurationMinutes: number | null;
    externalUrl: string | null;
    externalButtonLabel: string | null;
    weeklyAvailability: Array<{
      day: "monday" | "tuesday" | "wednesday" | "thursday" | "friday" | "saturday" | "sunday";
      enabled: boolean;
      startTime: string | null;
      endTime: string | null;
    }>;
    excludedDates: string[];
  };
}

export interface PricingOption {
  id: string;
  title: string;
  price: string;
  oldPrice?: string;
  description: string;
}

export interface SocialLink {
  id: string;
  network: "instagram" | "telegram" | "tiktok" | "youtube" | "other";
  url: string;
}

/**
 * Draft validation rules (soft)
 * Minimum required to save as draft
 */
export const DRAFT_REQUIRED = {
  sourceType: true,
  title: true,
} as const;

/**
 * Submit validation rules (strict)
 * Required for moderation submission
 */
export const SUBMIT_REQUIRED = {
  // Step 1
  sourceType: true,
  placeId_or_eventId: true,
  
  // Step 2
  offerKind: true,
  
  // Step 3
  title: true,
  shortDescription: true,
  description: true,
  ageGroups: true,
  
  // Step 4
  coverImage: true,
  
  // Step 5 (conditional on offer kind)
  format_conditions: true,
  
  // Step 6
  pricing: true,
  
  // Step 8
  ctaType: true,
} as const;
