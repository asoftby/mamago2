// Event Wizard Types

import type { ActivityFormat, AgePolicy } from "@prisma/client";
import type { EventFormatPreset } from "@/lib/business/eventFormatSignals";
import type { EventSeatMode } from "@/lib/booking/eventSeatPolicy";
import type { EventScheduleItem } from "@/components/admin/event-schedule/types";
import type {
  AgeBucket,
  AgeDetectionConfidence,
} from "@/lib/age/ageMapping";
import type { PublicationAccess } from "@/features/publication-access";
import type { PriceData } from "@/lib/priceItems";
import type { FaqItem } from "@/lib/faq/faqItems";
import type { CtaStepFormValue } from "@/components/business/wizard/shared/CtaStep";

export type EventWizardMode = "create" | "edit";

/**
 * Pending location — единственный источник правды о локации до публикации.
 * Хранится в scheduleJson.pendingLocation, Place в БД не создаётся.
 */
export type PendingLocationMode =
  | "EXISTING_PLACE"
  | "NEW_PLACE"
  | "PARSED_LOCATION"
  | "OFFSITE"
  | "TBA";

export interface PendingLocation {
  mode: PendingLocationMode;
  placeId?: string;
  title?: string;
  address?: string;
  city?: string;
  lat?: number;
  lng?: number;
  source?: "manual" | "parser";
  raw?: unknown;
  /** Google Places identifier resolved at selection time (NEW_PLACE only). */
  googlePlaceId?: string | null;
  /** Google address_components, kept for future enrichment/dedup use. */
  addressJson?: unknown[] | null;
  /** Auto-resolved district/metro from /api/geo/enrich-location (NEW_PLACE only). */
  districtAutoId?: string | null;
  metroAutoId?: string | null;
  metroAutoDistanceM?: number | null;
}

/**
 * Complete Event Form Data
 * Covers all 9 steps of the wizard
 */
export interface EventFormData {
  // Step 1: Basics
  title: string;
  format: ActivityFormat;
  schedulingKind: "SLOT" | "WINDOW" | null;
  /** Пресет «как проходит событие» → при сохранении маппится в сигналы в scheduleJson */
  eventFormats: EventFormatPreset[];
  /**
   * Legacy: зеркало одного корня `[categoryId]` при сохранении; multi-select не используется.
   */
  categoryIds: string[];
  /**
   * Для выбранного корня: не более одной подкатегории в значении.
   */
  subcategoryIdsByCategoryId: Record<string, string[]>;

  /** Корневая категория события (родитель листа в справочнике). */
  categoryId: string | null;
  /** Подкатегория (лист), если у корня есть дочерние — обязательна. */
  subcategoryId: string | null;
  /** Синхронизируется из справочника: у корня есть дочерние категории → нужна подкатегория. */
  primaryRootHasChildren: boolean;
  /** id опций сигнала age (Discovery / Signals) */
  ageRangeIds: string[];
  agePolicy: AgePolicy;
  /** Значения сигнала age для поля Activity.ageTags (синхронизируется с ageRangeIds) */
  ageTags: string[];
  ageDetection?: {
    raw: string | null;
    confidence: AgeDetectionConfidence;
    suggestedBuckets: AgeBucket[];
    normalizedLabel: string | null;
    parsedMinAge: number | null;
    parsedMaxAge: number | null;
  };
  /** Отключает авто-применение после первого осознанного действия пользователя. */
  ageDetectionUserOverride: boolean;
  /** Показывает, что текущее значение было именно автоприменено, а не выбрано вручную. */
  ageDetectionAutoApplied: boolean;
  /** id/values опций сигнала interests (Discovery / Signals, axis INTERESTS) */
  interestIds: string[];
  /**
   * Slug жанра (справочник Genre) по id корневой категории.
   * Загружается после выбора категории; ключ — `EventCategory.id` корня.
   */
  genreSlugByRootCategoryId: Record<string, string>;
  /** Slug выбранной категории (подкатегория или корень) — для кино и сохранения в scheduleJson */
  categorySlug: string | null;
  /** Подпись для review (корень → подкатегория), из справочника */
  categoryPathLabel: string | null;

  /** Категории «в программе» (many-to-many, только selectableInProgram). */
  programCategoryIds: string[];

  /**
   * Единая «Продолжительность» (минуты) одного сеанса/посещения — уровень
   * события. Показывается для категорий из EVENT_DURATION_CATEGORY_SLUGS
   * (см. supportsDurationForCategorySlug). Канон scheduleJson.durationMinutes,
   * заменяет частный cinema.duration.
   */
  durationMinutes?: number;

  // Cinema-specific (conditional on category slug, см. isCinemaEventCategorySlug)
  cinemaGenre?: string;
  cinemaTrailerUrl?: string;
  
  // Step 2: Description
  fullDescription: string; // maps to description
  
  // Step 3: Media
  coverImage: string | null; // coverImageId
  gallery: string[]; // ActivityImage[]
  reelsUrl?: string;
  
  // Step 4: Schedule (MVP: all dates use common time)
  scheduleMode: "single" | "multiple";
  dates: string[]; // YYYY-MM-DD
  scheduleItems: EventScheduleItem[];
  allDay: boolean;
  startTime: string; // HH:mm - common for all dates
  endTime: string; // HH:mm - common for all dates
  repeatEnabled: boolean;
  repeatUnit: "day" | "week" | "month" | "year" | null;
  repeatUntil: string | null; // YYYY-MM-DD
  
  // Step 5: Pricing & Participation
  pricingMode: "free" | "fixed" | "from" | "on_request";
  price: string;
  priceDetails: string; // Optional details for "from" mode (e.g., different ticket categories)
  priceItems: PriceData;
  publicationAccess: PublicationAccess | null;
  ctaStepDraft: CtaStepFormValue | null;
  ticketLink: string;
  /** Как попасть на событие (3 сценария; при загрузке старых данных нормализуется в маппере) */
  participationMode: "simple-booking" | "external-link" | "time-slots" | "walk-in" | "request" | "prebook";
  prebookMethod: "internal" | "phone" | "link" | null;
  prebookPhone: string;
  prebookUrl: string;

  // Simple booking fields
  simpleBookingDate: string | null; // YYYY-MM-DD
  simpleBookingTime: string | null; // HH:mm–HH:mm
  simpleBookingCapacity: number | null;
  /** One seat-accounting mode for every session in this event. */
  eventSeatMode: EventSeatMode;
  adultSeatCapacity: number | null;
  childSeatCapacity: number | null;
  
  // Time slots (advanced)
  timeSlots: {
    dates: Array<{
      id: string;
      isoDate: string;
      label: string;
      slots: Array<{
        id: string;
        startTime: string;
        endTime: string;
        capacity: number | null;
      }>;
    }>;
  };
  
  // Step 2: Location (EventVenue)
  locationSource: "PLACE" | "MANUAL" | null; // NEW: Track location data source
  venueKind: "PLACE" | "MANUAL" | "MOBILE" | "TBD" | null;
  placeId: string | null;
  venueName: string;
  address: string;
  city: string;
  lat: number | null;
  lng: number | null;
  
  // District fields (like Place)
  districtAutoId: string | null; // Automatically determined district ID
  districtManualId: string | null; // Manually selected district ID
  districtName: string | null; // District name for display
  
  // Metro fields (like Place)
  metroAutoId: string | null; // Automatically determined metro ID
  metroAutoDistanceM: number | null; // Distance to auto metro in meters
  metroManualId: string | null; // Manually selected metro ID
  metroManualDistanceM: number | null; // Distance to manual metro in meters
  metroName: string | null; // Metro name for display
  
  // Legacy fields (for backward compatibility)
  district: string;
  metro: string;
  
  source: "PLACE" | "ADDRESS_INPUT" | "MAP_PICKER" | "MOBILE" | "TBD" | null;
  venueNote: string;

  /**
   * Pending location — единственный источник правды о локации до публикации.
   * Хранится в scheduleJson.pendingLocation. Place в БД не создаётся.
   */
  pendingLocation: PendingLocation | null;
  
  // Step 7: Contacts
  contactMode: "inherit" | "override";
  /** Откуда событие берёт контакты; null — ещё не выбрано (см. effectiveContactSource). */
  contactSource: EventContactSource | null;
  phone: string;
  phoneLabel: string | null;
  phone2: string | null;
  phone2Label: string | null;
  phone3: string | null;
  phone3Label: string | null;
  website: string;
  socialLinks: SocialLink[];
  faqItems: FaqItem[];
  
  // Step 8: Organizer
  organizerMode: "existing" | "import" | "manual";
  organizerId: string | null;
  organizerName: string;
  organizerUnp: string;
  organizerPhone: string;
  organizerWebsite: string;
  organizerInstagram: string;

  /** Поводы, выбранные редактором (many-to-many, опционально). */
  occasionIds: string[];
}

export type EventContactSource = "organizer" | "place" | "custom";

export interface SocialLink {
  id: string; // client-side ID
  network: "instagram" | "telegram" | "tiktok" | "youtube" | "other";
  url: string;
}

/**
 * Draft validation rules (soft)
 * Minimum required to save as draft
 */
export const DRAFT_REQUIRED = {
  title: true,
  categoryId: true,
} as const;

/**
 * Submit validation rules (strict)
 * Required for moderation submission
 */
export const SUBMIT_REQUIRED = {
  // Step 1
  title: true,
  eventFormats: true,
  categoryId: true,
  ageRangeIds: true, // at least one id
  
  // Step 2
  fullDescription: true,
  
  // Step 3
  coverImage: true,
  
  // Step 4
  dates: true, // at least one
  startTime: true, // if allDay=false
  
  // Step 5
  price_or_ticketLink: true, // if isFree=false
  
  // Step 6
  location: true, // placeId OR (venueName + address + city)
  
  // Step 8
  organizerName: true,
} as const;
