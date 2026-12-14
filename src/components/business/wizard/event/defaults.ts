// Event Wizard Defaults

import type { EventFormData, SocialLink } from "./types";
import type { EventScheduleItem } from "@/components/admin/event-schedule/types";
import { isRichTextMeaningful } from "@/lib/richtext/utils";
import { DEFAULT_ACTIVITY_FORMAT } from "@/domain/activities/activity-format";
import { AgePolicy } from "@prisma/client";
import { getUnrestrictedEventAgeRangeIds } from "./unrestrictedAgeRangeIds";

/** Одна стартовая строка соцсетей (Instagram, URL пустой). */
export function createDefaultSocialLink(id?: string): SocialLink {
  return {
    id: id ?? `social-${Date.now()}`,
    network: "instagram",
    url: "",
  };
}

export function createDefaultScheduleItem(id = "default"): EventScheduleItem {
  return {
    id,
    isMultiDay: false,
    date: null,
    dateEnd: null,
    allDay: false,
    startTime: "10:00",
    endTime: "18:00",
    recurringEnabled: false,
    recurrenceInterval: 1,
    recurrenceUnit: "week",
    recurrenceUntil: null,
    isCollapsed: false,
  };
}

export function getDefaultFormData(): EventFormData {
  return {
    // Step 1: Basics
    title: "",
    format: DEFAULT_ACTIVITY_FORMAT,
    // Internal projection of the default single-day schedule; the editor no longer chooses this manually.
    schedulingKind: "SLOT",
    eventFormats: [],
    categoryIds: [],
    subcategoryIdsByCategoryId: {},
    categoryId: null,
    subcategoryId: null,
    primaryRootHasChildren: false,
    // «Любой» highlights every age chip except the separate #nokids control.
    ageRangeIds: getUnrestrictedEventAgeRangeIds(),
    agePolicy: AgePolicy.UNRESTRICTED,
    ageTags: [],
    ageDetection: {
      raw: null,
      confidence: "none",
      suggestedBuckets: [],
      normalizedLabel: null,
      parsedMinAge: null,
      parsedMaxAge: null,
    },
    ageDetectionUserOverride: false,
    ageDetectionAutoApplied: false,
    interestIds: [],
    genreSlugByRootCategoryId: {},
    categorySlug: null,
    categoryPathLabel: null,
    programCategoryIds: [],
    durationMinutes: undefined,
    cinemaGenre: "",
    cinemaTrailerUrl: "",
    
    // Step 2: Description
    fullDescription: "",
    
    // Step 3: Media
    coverImage: null,
    gallery: [],
    reelsUrl: "",
    
    // Step 4: Schedule (MVP: common time for all dates)
    scheduleMode: "single",
    dates: [],
    scheduleItems: [createDefaultScheduleItem()],
    allDay: false,
    startTime: "10:00",
    endTime: "18:00",
    repeatEnabled: false,
    repeatUnit: null,
    repeatUntil: null,
    
    // Step 5: Pricing & Participation
    pricingMode: "free",
    price: "",
    priceDetails: "",
    priceItems: { items: [], note: "" },
    publicationAccess: null,
    ctaStepDraft: null,
    ticketLink: "",
    participationMode: "walk-in",
    prebookMethod: null,
    prebookPhone: "",
    prebookUrl: "",
    simpleBookingDate: null,
    simpleBookingTime: null,
    simpleBookingCapacity: null,
    eventSeatMode: "ALL",
    adultSeatCapacity: null,
    childSeatCapacity: null,
    timeSlots: { dates: [] },
    
    // Step 2: Location (EventVenue)
    locationSource: null, // NEW: Track location data source
    venueKind: null,
    placeId: null,
    venueName: "",
    address: "",
    city: "",
    lat: null,
    lng: null,
    
    // District fields
    districtAutoId: null,
    districtManualId: null,
    districtName: null,
    
    // Metro fields
    metroAutoId: null,
    metroAutoDistanceM: null,
    metroManualId: null,
    metroManualDistanceM: null,
    metroName: null,
    
    // Legacy fields
    district: "",
    metro: "",
    
    source: null,
    venueNote: "",
    pendingLocation: null,
    
    // Step 7: Contacts
    contactMode: "inherit",
    contactSource: null,
    phone: "",
    phoneLabel: null,
    phone2: null,
    phone2Label: null,
    phone3: null,
    phone3Label: null,
    website: "",
    socialLinks: [createDefaultSocialLink("social-initial")],
    faqItems: [],
    
    // Step 8: Organizer
    organizerMode: "manual",
    organizerId: null,
    organizerName: "",
    organizerUnp: "",
    organizerPhone: "",
    organizerWebsite: "",
    organizerInstagram: "",

    // Occasions
    occasionIds: [],
  };
}

/**
 * Check if form has meaningful content for autosave
 */
export function hasMeaningfulContent(data: EventFormData): boolean {
  return !!(
    data.title ||
    isRichTextMeaningful(data.fullDescription) ||
    data.categoryId ||
    (data.interestIds?.length ?? 0) > 0 ||
    data.dates.length > 0
  );
}

/**
 * Check if form meets minimum draft requirements
 */
export function canSaveAsDraft(data: EventFormData): boolean {
  const categoryOk =
    !!data.categoryId && (!data.primaryRootHasChildren || !!data.subcategoryId);
  return !!(data.title.trim().length > 0 && categoryOk);
}
