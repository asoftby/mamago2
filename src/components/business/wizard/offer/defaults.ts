// Offer Wizard Defaults
// Refactored for multi-type support (SINGLE, REGULAR, CAMP)

import { defaultOfferSchedule } from "@/lib/offers/offerSchedule";
import type { OfferFormData, SocialLink } from "./types";
import { AgePolicy } from "@prisma/client";
import { defaultClassConditions, defaultClassContent } from "./classOfferForm";

export function createDefaultSocialLink(id?: string): SocialLink {
  return {
    id: id ?? `offer-social-${Date.now()}`,
    network: "instagram",
    url: "",
  };
}

export function getDefaultFormData(defaultPlaceId: string | null = null): OfferFormData {
  return {
    // Step 1: Offer Type
    offerWizardType: null,
    productType: null,
    requestedPlacements: [],
    placementStatuses: {},
    birthdayDetails: {
      locationType: null,
      durationMinutes: null,
      minChildren: null,
      maxChildren: null,
      included: "",
      program: "",
      note: "",
      includedCategories: [],
      prepaymentTerms: "",
      cancellationTerms: "",
    },
    
    // Legacy fields (for backward compatibility)
    offerKind: null,
    durationType: null,
    serviceType: null,
    locationType: null,
    intent: null,
    
    // Step 2: Details / Public Information
    title: "",
    shortDescription: "",
    description: "",
    venuePitch: "",
    visitorNote: "",
    ageGroups: [],
    agePolicy: AgePolicy.UNRESTRICTED,
    campProgramType: null,
    
    // Step 3: Media
    placeId: defaultPlaceId,
    placeTitle: "",
    coverImage: null,
    gallery: [],
    videoUrl: null,
    
    // Step 4: Conditions / Camp Schedule
    // Class fields
    classDuration: "",
    classGroupSize: "",
    classFormat: null,
    classContent: defaultClassContent(),
    classConditions: defaultClassConditions(),
    
    // Camp schedule fields
    campSessions: [],
    campSessionDuration: "",
    campStayDuration: "",
    campPlacesCount: null,
    campGroupSize: null,
    campDaySchedule: "",
    campCanSelectDays: false,
    campHasExtendedCare: false,
    
    // PARTY_SERVICE filterable fields (Phase 3b-2); PARTY_PACKAGE shares occasions (Phase 3b-3)
    partyCategory: null,
    occasions: [],
    
    // Step 5 (for CAMP): Accommodation
    accommodationProvided: false,
    accommodationType: "",
    accommodationAddress: "",
    accommodationRooms: "",
    accommodationConditions: "",
    campIncludedMeals: [],
    mealInfo: "",
    transferInfo: "",
    whatToBring: "",
    campSafetyInfo: "",
    campMedicalInfo: "",
    
    // Step 5/6: Pricing
    pricingMode: "single",
    singlePrice: "",
    singleCurrency: "BYN",
    priceCaption: "",
    pricingOptions: [],
    promotionDetails: "",
    
    // Step 6/7: Contacts
    contactSource: "manual",
    phone: "",
    phoneLabel: null,
    phone2: null,
    phone2Label: null,
    phone3: null,
    phone3Label: null,
    website: "",
    socialLinks: [],
    faqItems: [],
    
    // Step 7/8: CTA and Publication
    publicationAccess: null,
    ctaType: null,
    ctaPhone: "",
    ctaLink: "",
    ctaInstructions: "",

    // Signals (DISCOVERY domain, entityType=OFFER)
    signalIds: [],
    classChipSlugs: [],
    categoryIds: [],
    interestSlugs: [],
    schedule: defaultOfferSchedule(),
    
    // PLACE_VISIT type-specific details
    placeVisitDetails: {
      entryModel: null,
      amenities: [],
    },

    // Booking Settings (only for ctaType = "забронировать")
    bookingSettings: {
      mode: null,
      selectionType: null,
      availableDaysAhead: null,
      capacityPerUnit: null,
      leadTime: null,
      slotDurationMinutes: null,
      externalUrl: null,
      externalButtonLabel: null,
      weeklyAvailability: [
        { day: "monday", enabled: false, startTime: null, endTime: null },
        { day: "tuesday", enabled: false, startTime: null, endTime: null },
        { day: "wednesday", enabled: false, startTime: null, endTime: null },
        { day: "thursday", enabled: false, startTime: null, endTime: null },
        { day: "friday", enabled: false, startTime: null, endTime: null },
        { day: "saturday", enabled: false, startTime: null, endTime: null },
        { day: "sunday", enabled: false, startTime: null, endTime: null },
      ],
      excludedDates: [],
    },
  };
}

/**
 * Check if form has meaningful content for autosave
 */
export function hasMeaningfulContent(data: OfferFormData): boolean {
  return !!(
    data.productType ||
    data.offerKind ||
    data.title ||
    data.shortDescription
  );
}

/**
 * Check if form meets minimum draft requirements
 */
export function canSaveAsDraft(data: OfferFormData): boolean {
  return !!(
    (data.productType || data.offerKind) &&
    data.title.trim().length > 0
  );
}

/**
 * Auto-determine intent based on source and offer kind
 */
export function determineIntent(data: OfferFormData): "куда_пойти" | "занятия" | "день_рождения" | null {
  if (!data.offerKind) return null;
  
  if (data.offerKind === "course") {
    if (data.durationType === "camp") return "занятия";
    return "занятия";
  }
  if (data.offerKind === "birthday") return "день_рождения";
  if (data.offerKind === "service") return "день_рождения";
  
  return null;
}

/**
 * Auto-suggest CTA type based on offer data
 */
export function suggestCTAType(data: OfferFormData): "записаться" | "забронировать" | "купить_билет" | "отправить_заявку" | "перейти_на_сайт" | null {
  if (!data.offerKind) return null;
  
  switch (data.offerKind) {
    case "course":
      return "записаться";
    case "birthday":
      return "отправить_заявку";
    case "service":
      return "отправить_заявку";
    default:
      return null;
  }
}
