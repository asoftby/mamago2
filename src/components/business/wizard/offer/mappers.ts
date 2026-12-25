import { classMayOmitPlace } from "./classOfferForm";
import type { OfferKind, OfferStatus, PartyCategory, PartyOccasion } from "@prisma/client";
import type {
  OfferFormData,
  CampLodgingTypeKey,
  OfferPlacementKey,
  OfferPlacementStatus,
  OfferProductType,
  BirthdayLocationType,
  PlaceAmenityKey,
  PlaceEntryModel,
  PackageComponentFormRow,
} from "./types";
import { getDefaultFormData } from "./defaults";
import {
  placeDetails as placeDetailsSchema,
  classDetails as classDetailsSchema,
  serviceDetails as serviceDetailsSchema,
} from "@/lib/offers/offer-types/details-schemas";
import { sanitizePartyCategoryFields } from "@/lib/offers/partyCategoryDetails";
import type { PublicationAccess } from "@/features/publication-access";
import {
  bookingMethodFromColumns,
  buildScheduleInput,
  buildChangedScheduleInput,
  defaultOfferHours,
  defaultOfferSchedule,
  normalizeClosedDates,
  type OfferScheduleForm,
  type OfferScheduleInput,
} from "@/lib/offers/offerSchedule";
import {
  classPricingDraftFromDetails,
  classScheduleInputSchema,
  defaultClassSchedule,
  groupsFromRules,
  offerIsClass,
  type ClassTariffKind,
} from "@/lib/offers/offerClassSchedule";
import type { OpeningHoursData } from "@/components/openingHours/openingHours.types";
import {
  createExcerpt,
  normalizeRichTextEditorValue,
  plainTextToRichTextHtml,
} from "@/lib/richtext/utils";
import { normalizeRichTextCurrency } from "@/lib/formatters/format-price";
import { partyMoneyToNumber, usesPartyStrictMoney } from "@/lib/offers/partyOfferMoney";
import { parseMoney } from "@/lib/money/parseMoney";
import {
  getCombinedAgeRange,
  isValidAgeKey,
  sortAgeKeys,
  AGE_OPTIONS,
} from "@/lib/config/ages";
import {
  normalizeCampSessionsFromDb,
  normalizeCampMealsFromDb,
  sortCampSessions,
} from "./campOfferModel";
import { normalizeFaqItems } from "@/lib/faq/faqItems";
import { readClassGroupProfiles, readClassTeachers } from "@/lib/offers/offerClassContent";
import {
  buildClassContentInput,
  defaultClassConditions,
  experienceFromMonths,
  legacyClassAges,
} from "./classOfferForm";

const PLACE_AMENITY_KEYS = new Set<PlaceAmenityKey>([
  "parking",
  "cafe",
  "stroller",
  "changing_table",
]);

function parsePlaceVisitDetailsFromDb(
  details: unknown,
): OfferFormData["placeVisitDetails"] {
  const parsed = placeDetailsSchema.safeParse(details);
  if (!parsed.success) {
    return { entryModel: null, amenities: [] };
  }
  return {
    entryModel: (parsed.data.entryModel ?? null) as PlaceEntryModel | null,
    amenities: (parsed.data.amenities ?? []).filter((a): a is PlaceAmenityKey =>
      PLACE_AMENITY_KEYS.has(a as PlaceAmenityKey),
    ),
  };
}

function parseServiceDetailsFromDb(details: unknown): {
  program: string;
  included: string;
  note: string;
  durationMinutes: number | null;
  mountMinutes: number | null;
  categoryFields: unknown;
  prepaymentTerms: string;
  cancellationTerms: string;
  includedCategories: PartyCategory[];
} {
  const parsed = serviceDetailsSchema.safeParse(details);
  const d = parsed.success ? parsed.data : null;
  const raw = details && typeof details === "object" && !Array.isArray(details)
    ? details as Record<string, unknown>
    : {};
  const acceptedCategories = new Set<PartyCategory>([
    "VENUE", "ANIMATOR", "SHOW", "MASTER_CLASS", "CAKE",
    "FOOD", "DECOR", "PHOTO", "PROGRAM", "OTHER",
  ]);
  return {
    program: d?.program ?? "",
    included: d?.included ?? "",
    note: d?.note ?? "",
    durationMinutes: d?.durationMinutes ?? null,
    mountMinutes: d?.mountMinutes ?? null,
    categoryFields: d?.categoryFields,
    prepaymentTerms: d?.prepaymentTerms ?? "",
    cancellationTerms: d?.cancellationTerms ?? "",
    includedCategories: Array.isArray(raw.includedCategories)
      ? raw.includedCategories.filter(
        (item): item is PartyCategory => typeof item === "string" && acceptedCategories.has(item as PartyCategory),
      )
      : [],
  };
}

function parseActivityDetailsFromDb(details: unknown): {
  classDuration: string;
  classGroupSize: string;
  classFormat: OfferFormData["classFormat"];
  classConditions: OfferFormData["classConditions"];
} {
  const parsed = classDetailsSchema.safeParse(details);
  if (!parsed.success) return { classDuration: "", classGroupSize: "", classFormat: null, classConditions: defaultClassConditions() };
  const { duration, groupSize, format, ownSection, parentPresence, whatToBring, features } = parsed.data;
  return {
    classDuration: duration ?? "",
    classGroupSize: groupSize ?? "",
    classFormat: (format ?? null) as OfferFormData["classFormat"],
    classConditions: {
      ownSection: ownSection ?? null,
      parentPresence: parentPresence ?? null,
      whatToBring: whatToBring ?? "",
      features: features ?? [],
    },
  };
}

type OfferClassColumns = {
  agePolicy: import("@prisma/client").AgePolicy;
  classFormat?: import("@prisma/client").ActivityFormat | null;
  classOnlinePlatform?: string | null;
  classLanguages?: string[];
  classDirections?: string[];
  classAgeGroups?: string[];
  classGroupProfiles?: unknown;
  classTeachers?: unknown;
};

/** Колонки занятия → форма. Старому предложению подставляем офлайн и его общий возраст. */
function classContentFromOffer(
  offer: OfferClassColumns,
  groupIds: string[],
  offerAges: string[],
): OfferFormData["classContent"] {
  const profiles = readClassGroupProfiles(offer.classGroupProfiles);
  const fallbackAges = offer.classAgeGroups?.length ? [] : legacyClassAges(offerAges, offer.agePolicy);
  return {
    format: offer.classFormat ?? "OFFLINE",
    onlinePlatform: offer.classOnlinePlatform ?? null,
    languages: offer.classLanguages ?? [],
    directions: offer.classDirections ?? [],
    groups: groupIds.map((id) =>
      profiles.find((profile) => profile.id === id) ?? { id, ageGroups: fallbackAges, format: null }),
    ageGroups: offer.classAgeGroups?.length ? offer.classAgeGroups : fallbackAges,
    teachers: readClassTeachers(offer.classTeachers).map(({ role, experienceMonths, ...teacher }) => ({
      ...teacher,
      role: role ?? "",
      ...experienceFromMonths(experienceMonths),
    })),
  };
}

const CAMP_LODGING_KEYS = new Set<CampLodgingTypeKey>([
  "hotel",
  "resort_base",
  "camping",
  "cottage",
  "sanatorium",
  "other",
]);

function parseCampLodgingTypeFromDb(
  value: string | null | undefined,
): CampLodgingTypeKey | "" {
  if (!value) return "";
  return CAMP_LODGING_KEYS.has(value as CampLodgingTypeKey)
    ? (value as CampLodgingTypeKey)
    : "";
}

function parseCampProgramTypeFromDb(
  v: string | null | undefined,
): OfferFormData["campProgramType"] {
  if (v === "городской" || v === "выездной" || v === "смешанный") return v;
  return null;
}

function inferOfferWizardTypeFromOffer(offer: {
  productType?: OfferProductType | null;
  campProgramType?: string | null;
  campSessions?: unknown;
}): OfferFormData["offerWizardType"] {
  if (offer.productType === "CAMP") return "CAMP";
  if (offer.productType === "REGULAR_ACTIVITY") return "REGULAR";
  if (
    offer.productType === "PLACE_VISIT" ||
    offer.productType === "ONE_TIME_ACTIVITY" ||
    offer.productType === "PARTY_SERVICE" ||
    offer.productType === "PARTY_PACKAGE"
  ) {
    return "SINGLE";
  }
  if (parseCampProgramTypeFromDb(offer.campProgramType)) return "CAMP";
  const sessions = normalizeCampSessionsFromDb(offer.campSessions);
  if (sessions.length > 0) return "CAMP";
  return null;
}

function inferProductTypeFromOffer(offer: {
  productType?: OfferProductType | null;
  campProgramType?: string | null;
  kind: OfferKind;
}): OfferProductType {
  if (offer.productType) return offer.productType;
  if (parseCampProgramTypeFromDb(offer.campProgramType)) return "CAMP";
  if (offer.kind === "EVENT") return "ONE_TIME_ACTIVITY";
  return "PLACE_VISIT";
}

function inferProductTypeFromForm(data: OfferFormData): OfferProductType | undefined {
  if (data.productType) return data.productType;
  if (data.offerWizardType === "CAMP") return "CAMP";
  if (data.offerWizardType === "REGULAR") return "REGULAR_ACTIVITY";
  return undefined;
}

function createDefaultBookingSettings(): OfferFormData["bookingSettings"] {
  return {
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
  };
}

function inferLegacyOfferCtaFields(offer: {
  productType?: OfferProductType | null;
  kind: OfferKind;
  bookingEnabled?: boolean | null;
  bookingMode?: "NONE" | "REQUEST_ONLY" | "EXTERNAL" | "USE_PUBLICATION_DATES" | "USE_PUBLICATION_SLOTS" | null;
  bookingPhone?: string | null;
  bookingNote?: string | null;
  contactWebsite?: string | null;
}): Pick<
  OfferFormData,
  "publicationAccess" | "ctaType" | "ctaPhone" | "ctaLink" | "ctaInstructions" | "bookingSettings"
> {
  const bookingSettings = createDefaultBookingSettings();
  const ctaInstructions = offer.bookingNote ?? "";

  if (offer.bookingEnabled) {
    if (offer.bookingMode === "USE_PUBLICATION_SLOTS") {
      return {
        publicationAccess: {
          method: "timeslots",
          instructions: ctaInstructions,
          timeSlots: [
            {
              id: "legacy-slot",
              date: "2099-01-01",
              startTime: "10:00",
              endTime: "11:00",
              capacity: 1,
            },
          ],
        },
        ctaType: "забронировать",
        ctaPhone: offer.bookingPhone ?? "",
        ctaLink: "",
        ctaInstructions,
        bookingSettings: {
          ...bookingSettings,
          mode: "slot",
          selectionType: "date_time",
          availableDaysAhead: 30,
          capacityPerUnit: 1,
          slotDurationMinutes: 60,
          weeklyAvailability: bookingSettings.weeklyAvailability.map((day, index) =>
            index === 0
              ? { ...day, enabled: true, startTime: "10:00", endTime: "11:00" }
              : day,
          ),
        },
      };
    }

    if (offer.bookingMode === "USE_PUBLICATION_DATES") {
      return {
        publicationAccess: {
          method: "timeslots",
          instructions: ctaInstructions,
          timeSlots: [
            {
              id: "legacy-date",
              date: "2099-01-01",
              startTime: "",
              endTime: undefined,
              capacity: 1,
            },
          ],
        },
        ctaType: "забронировать",
        ctaPhone: offer.bookingPhone ?? "",
        ctaLink: "",
        ctaInstructions,
        bookingSettings: {
          ...bookingSettings,
          mode: "request",
          selectionType: "date_only",
          availableDaysAhead: 30,
          capacityPerUnit: 1,
        },
      };
    }

    return {
      publicationAccess: {
        method: "prebooking",
        phone: offer.bookingPhone ?? "",
        instructions: ctaInstructions,
      },
      ctaType: "записаться",
      ctaPhone: offer.bookingPhone ?? "",
      ctaLink: "",
      ctaInstructions,
      bookingSettings,
    };
  }

  if (offer.contactWebsite?.trim()) {
    return {
      publicationAccess: {
        method: "external",
        externalUrl: offer.contactWebsite,
        instructions: ctaInstructions,
      },
      ctaType: "перейти_на_сайт",
      ctaPhone: "",
      ctaLink: offer.contactWebsite,
      ctaInstructions,
      bookingSettings,
    };
  }

  if (offer.productType === "CAMP" || offer.kind === "SERVICE") {
    return {
      publicationAccess: null,
      ctaType: "записаться",
      ctaPhone: "",
      ctaLink: "",
      ctaInstructions,
      bookingSettings,
    };
  }

  return {
    publicationAccess: null,
    ctaType: null,
    ctaPhone: "",
    ctaLink: "",
    ctaInstructions,
    bookingSettings,
  };
}

function inferRequestedPlacementsFromForm(
  data: OfferFormData,
  productType: OfferProductType | undefined,
): OfferPlacementKey[] | undefined {
  if (data.productType) return data.requestedPlacements;
  if (data.requestedPlacements.length > 0) return data.requestedPlacements;
  if (!productType) return undefined;

  switch (productType) {
    case "CAMP":
      return ["CAMPS"];
    case "REGULAR_ACTIVITY":
      return ["CLASSES"];
    case "ONE_TIME_ACTIVITY":
      return ["CLASSES"];
    default:
      return undefined;
  }
}

/** Основной раздел типа обязателен: старые офферы могли сохраниться без него — добавляем, остальное не трогаем. */
export function ensurePrimaryPlacements(
  current: OfferPlacementKey[],
  productType: OfferProductType | undefined,
): OfferPlacementKey[] {
  if (current.length === 0) return defaultRequestedPlacementsForProductType(productType);
  const missing = defaultRequestedPlacementsForProductType(productType).filter(
    (key) => !current.includes(key),
  );
  return missing.length > 0 ? [...current, ...missing] : current;
}

/** Краткое описание ≤ 120 символов из основного описания (в БД хранится одно поле `Offer.description`). */
export function shortDescriptionFromDescription(description: string | null | undefined): string {
  if (!description) return "";
  const plain = createExcerpt(description, 120);
  return plain.length <= 120 ? plain : createExcerpt(description, 117);
}

function defaultRequestedPlacementsForProductType(
  productType: OfferProductType | undefined,
): OfferPlacementKey[] {
  switch (productType) {
    case "CAMP":
      return ["CAMPS"];
    case "REGULAR_ACTIVITY":
      return ["CLASSES"];
    case "ONE_TIME_ACTIVITY":
      return ["CLASSES"];
    case "PLACE_VISIT":
      return ["WHERE_TO_GO"];
    case "PARTY_SERVICE":
    case "PARTY_PACKAGE":
      return ["BIRTHDAY"];
    default:
      return [];
  }
}

function parsePlacementKeyArray(
  placements: unknown,
): OfferPlacementKey[] {
  if (!Array.isArray(placements)) return [];

  return placements
    .map((placement) =>
      placement &&
      typeof placement === "object" &&
      "key" in placement &&
      typeof placement.key === "string"
        ? placement.key
        : null,
    )
    .filter(
      (key): key is OfferPlacementKey =>
        key === "WHERE_TO_GO" ||
        key === "CLASSES" ||
        key === "CAMPS" ||
        key === "BIRTHDAY",
    );
}

function parsePlacementStatusMap(
  placements: unknown,
): OfferFormData["placementStatuses"] {
  if (!Array.isArray(placements)) return {};

  return placements.reduce<OfferFormData["placementStatuses"]>((acc, placement) => {
    if (
      placement &&
      typeof placement === "object" &&
      "key" in placement &&
      "status" in placement &&
      typeof placement.key === "string" &&
      typeof placement.status === "string"
    ) {
      const key = placement.key;
      const status = placement.status;
      if (
        (key === "WHERE_TO_GO" ||
          key === "CLASSES" ||
          key === "CAMPS" ||
          key === "BIRTHDAY") &&
        (status === "REQUESTED" ||
          status === "APPROVED" ||
          status === "REJECTED")
      ) {
        acc[key as OfferPlacementKey] = status as OfferPlacementStatus;
      }
    }
    return acc;
  }, {});
}

function formKindToApiKind(
  data: OfferFormData
): "VISIT" | "CLASS" | "PARTY" | "EVENT_TICKET" {
  if (data.offerWizardType === "CAMP") return "CLASS";
  if (data.durationType === "camp") return "CLASS";
  if (data.offerKind === "birthday") return "PARTY";
  if (data.offerKind === "course") {
    return data.durationType === "recurring" ? "CLASS" : "VISIT";
  }
  if (data.offerKind === "service") return "VISIT";
  return "VISIT";
}

function mapCtaToApi(
  cta: OfferFormData["ctaType"]
): "BOOK" | "RESERVE" | "BUY_TICKET" | "SEND_REQUEST" | "VISIT_WEBSITE" {
  const map: Record<
    NonNullable<OfferFormData["ctaType"]>,
    "BOOK" | "RESERVE" | "BUY_TICKET" | "SEND_REQUEST" | "VISIT_WEBSITE"
  > = {
    записаться: "BOOK",
    забронировать: "RESERVE",
    купить_билет: "BUY_TICKET",
    отправить_заявку: "SEND_REQUEST",
    перейти_на_сайт: "VISIT_WEBSITE",
  };
  if (cta && map[cta]) return map[cta];
  return "BOOK";
}

function parsePrice(value: string): number | undefined {
  const n = parseFloat(String(value).replace(",", ".").trim());
  return Number.isFinite(n) ? n : undefined;
}

/** «120,50» → «120.50» for the server's decimal regex; invalid values stay as typed (blocked by validation). */
function normalizePackageComponentMoney(rows: PackageComponentFormRow[]): PackageComponentFormRow[] {
  const normalize = (value: string | null, allowZero: boolean) => {
    if (value === null) return null;
    const result = parseMoney(value, { allowZero });
    return result.ok ? result.decimal : value;
  };
  return rows.map((row) => ({
    ...row,
    removalCreditByn: normalize(row.removalCreditByn, false),
    ...(row.addon ? { addon: { ...row.addon, priceDeltaByn: normalize(row.addon.priceDeltaByn, true) } } : {}),
  }));
}

function richTextToLegacyPriceText(html: string): string | undefined {
  const excerpt = createExcerpt(html, 80);
  return excerpt || undefined;
}

function deriveOfferApiFieldsFromPublicationAccess(
  access: PublicationAccess | null,
  data: OfferFormData,
): {
  ctaType: "BOOK" | "RESERVE" | "BUY_TICKET" | "SEND_REQUEST" | "VISIT_WEBSITE";
  phone?: string;
  website?: string;
  bookingInstructions?: string;
} {
  if (!access) {
    return {
      ctaType: mapCtaToApi(data.ctaType),
      phone: (data.ctaPhone || data.phone).trim() || undefined,
      website: (data.ctaLink || data.website).trim() || undefined,
      bookingInstructions: data.ctaInstructions.trim() || undefined,
    };
  }

  switch (access.method) {
    case "details":
      return {
        ctaType: "VISIT_WEBSITE",
        website: access.externalUrl?.trim() || data.website.trim() || undefined,
        bookingInstructions: access.instructions?.trim() || undefined,
      };
    case "ticket":
      return {
        ctaType: "BUY_TICKET",
        website: access.ticketUrl?.trim() || undefined,
        bookingInstructions: access.instructions?.trim() || undefined,
      };
    case "timeslots":
      return {
        ctaType: "RESERVE",
        bookingInstructions: access.instructions?.trim() || undefined,
      };
    case "prebooking":
      return {
        ctaType: access.externalUrl?.trim() ? "SEND_REQUEST" : "BOOK",
        phone: access.phone?.trim() || undefined,
        website: access.externalUrl?.trim() || undefined,
        bookingInstructions: access.instructions?.trim() || undefined,
      };
    case "external":
      return {
        ctaType: "VISIT_WEBSITE",
        website: access.externalUrl?.trim() || undefined,
        bookingInstructions: access.instructions?.trim() || undefined,
      };
    case "contact":
      return {
        ctaType: "SEND_REQUEST",
        phone: access.phone?.trim() || undefined,
        bookingInstructions: access.instructions?.trim() || undefined,
      };
    default:
      return {
        ctaType: "BOOK",
      };
  }
}

function ageGroupsToMonths(ageGroups: string[]): {
  ageMinMonths?: number;
  ageMaxMonths?: number;
} {
  if (!ageGroups.length) return {};

  const normalized = sortAgeKeys(ageGroups.filter(isValidAgeKey));
  const range = getCombinedAgeRange(normalized);
  if (!range) return {};

  return {
    ageMinMonths: range.minMonths,
    ageMaxMonths: range.maxMonths ?? undefined,
  };
}

function monthsToAgeGroups(
  ageMinMonths: number | null | undefined,
  ageMaxMonths: number | null | undefined,
): string[] {
  if (ageMinMonths == null && ageMaxMonths == null) return [];

  const minMonths = ageMinMonths ?? 0;
  const maxMonths = ageMaxMonths ?? null;
  const maxBoundary = maxMonths ?? Number.POSITIVE_INFINITY;

  const exactGroups = AGE_OPTIONS
    .filter((option) => {
      const optionMax = option.maxMonths ?? Number.POSITIVE_INFINITY;
      return option.minMonths >= minMonths && optionMax <= maxBoundary;
    })
    .map((option) => option.key);

  if (exactGroups.length > 0) {
    return exactGroups;
  }

  return AGE_OPTIONS
    .filter((option) => {
      const optionMax = option.maxMonths ?? Number.POSITIVE_INFINITY;
      return option.minMonths <= minMonths && optionMax >= maxBoundary;
    })
    .map((option) => option.key);
}

/**
 * Validate video URL (YouTube, YouTube Shorts, Instagram Reels)
 */
export function isValidVideoUrl(url: string): boolean {
  if (!url.trim()) return true; // Optional field
  
  const videoUrlPatterns = [
    /^https?:\/\/(www\.)?youtube\.com\/watch\?v=[\w-]+/,
    /^https?:\/\/(www\.)?youtu\.be\/[\w-]+/,
    /^https?:\/\/(www\.)?youtube\.com\/shorts\/[\w-]+/,
    /^https?:\/\/(www\.)?instagram\.com\/reel\/[\w-]+/,
    /^https?:\/\/(www\.)?instagram\.com\/p\/[\w-]+/,
  ];
  
  return videoUrlPatterns.some((pattern) => pattern.test(url));
}

/** Drafts retain unfinished groups in details.classPricingDraft.
 * Never send a partially invalid class schedule through the strict API schema:
 * preserving the last valid persisted schedule is safer than overwriting it
 * with a lossy conversion. Publishing always uses strict validation instead.
 */
function draftSafeSchedule(input: OfferScheduleInput | undefined): OfferScheduleInput | undefined {
  if (!input?.classSchedule || classScheduleInputSchema.safeParse(input.classSchedule).success) return input;
  const { classSchedule: _invalidClassSchedule, ...safe } = input;
  void _invalidClassSchedule;
  return Object.keys(safe).length ? safe : undefined;
}

/** POST /api/business/offers — matches createOfferSchema */
export function buildOfferCreatePayload(
  data: OfferFormData,
  opts?: {
    status?: "DRAFT" | "PENDING" | "PUBLISHED";
    wizardCompletedSteps?: string[];
    /** Идемпотентность create: повтор запроса с тем же id не создаёт дубль */
    createRequestId?: string;
    /** Новый мастер: отправлять шаг «Расписание». Старый мастер расписание не трогает. */
    includeSchedule?: boolean;
  }
) {
  if (!data.placeId && !classMayOmitPlace(data)) {
    throw new Error("placeId is required to create offer payload");
  }
  // Group tariffs are the source of truth for regular classes.
  // The legacy offer price is only the lowest-price catalog projection.
  const regularTariffPrices = data.productType === "REGULAR_ACTIVITY"
    ? data.schedule.classSchedule.groups.flatMap((group) => (group.tariffs ?? [])
        .map((tariff) => parsePrice(tariff.price))
        .filter((price): price is number => price !== null && Number.isFinite(price)))
    : [];
  const regularLowestPrice = regularTariffPrices.length ? Math.min(...regularTariffPrices) : null;
  // Party offers convert money strictly; invalid input is never sent as a parseFloat prefix.
  const toApiPrice = usesPartyStrictMoney(data.productType) ? partyMoneyToNumber : parsePrice;
  const pricingMode = regularLowestPrice !== null ? "SINGLE" : data.pricingMode === "multiple" ? "MULTIPLE" : "SINGLE";
  const ages = ageGroupsToMonths(data.ageGroups);
  const accessFields = deriveOfferApiFieldsFromPublicationAccess(
    data.publicationAccess,
    data,
  );
  const productType = inferProductTypeFromForm(data);
  const requestedPlacements = inferRequestedPlacementsFromForm(data, productType);

  const base = {
    source: "PLACE" as const,
    createRequestId: opts?.createRequestId,
    selectedPlace: data.placeId ? { id: data.placeId } : undefined,
    kind: formKindToApiKind(data),
    title: data.title.trim() || "Новое предложение",
    shortDescription: data.shortDescription.trim() || "—",
    description: data.description?.trim() || "",
    venuePitch: data.venuePitch?.trim() || null,
    visitorNote: data.visitorNote?.trim() || null,
    ageMinMonths: data.agePolicy === "SPECIFIC" ? ages.ageMinMonths ?? null : null,
    ageMaxMonths: data.agePolicy === "SPECIFIC" ? ages.ageMaxMonths ?? null : null,
    agePolicy: data.agePolicy,
    coverImage: data.coverImage ?? undefined,
    videoUrl: data.videoUrl?.trim() || undefined,
    priceCaption:
      data.offerWizardType === "CAMP"
        ? undefined
        : data.priceCaption?.trim() || undefined,
    promotionDetails:
      data.offerWizardType === "CAMP"
        ? undefined
        : data.promotionDetails?.trim() || undefined,
    promotionalOffer:
      data.offerWizardType === "CAMP"
        ? undefined
        : createExcerpt(data.promotionDetails, 120) || undefined,
    pricingMode,
    singlePrice:
      data.offerWizardType === "CAMP" ? undefined : (regularLowestPrice ?? toApiPrice(data.singlePrice)),
    singlePriceLabel:
      data.offerWizardType === "CAMP"
        ? undefined
        : richTextToLegacyPriceText(data.priceCaption),
    pricingOptions:
      data.offerWizardType === "CAMP" || regularLowestPrice !== null
        ? []
        : data.pricingOptions.map((o) => ({
            title: o.title.trim(),
            price: toApiPrice(o.price) ?? 0,
            oldPrice: o.oldPrice ? toApiPrice(o.oldPrice) : undefined,
            description: o.description?.trim() || undefined,
          })),
    ctaType: accessFields.ctaType,
    phone: accessFields.phone,
    website: accessFields.website,
    bookingInstructions: accessFields.bookingInstructions,
    contactSource: data.contactSource,
    contactPhone: data.phone.trim() || undefined,
    contactPhoneLabel: data.phoneLabel?.trim() || null,
    contactPhone2: data.phone2?.trim() || null,
    contactPhone2Label: data.phone2Label?.trim() || null,
    contactPhone3: data.phone3?.trim() || null,
    contactPhone3Label: data.phone3Label?.trim() || null,
    contactWebsite: data.website.trim() || undefined,
    contactSocialLinks: data.socialLinks
      .filter((link) => link.url.trim().length > 0)
      .map((link) => ({
        id: link.id,
        network: link.network,
        url: link.url.trim(),
      })),
    discoverySignalIds: data.signalIds,
    classChipSlugs: data.classChipSlugs,
    categoryIds: data.categoryIds,
    interestSlugs: data.interestSlugs,
    ...(opts?.includeSchedule ? { schedule: opts.status === "DRAFT"
      ? draftSafeSchedule(buildScheduleInput(data.schedule, productType, data.classDuration))
      : buildScheduleInput(data.schedule, productType, data.classDuration) } : {}),
    wizardCompletedSteps: opts?.wizardCompletedSteps,
    faqItems: normalizeFaqItems(data.faqItems),
    status: opts?.status ?? "DRAFT",
    gallery: data.gallery ?? [],
    productType,
    requestedPlacements,
    ...(productType === "PARTY_PACKAGE" && data.pricingMode !== "multiple" ? { partyPriceMode: data.partyPriceMode ?? "EXACT" } : {}),
    ...(productType === "PARTY_PACKAGE" && data.packageComponents !== undefined ? {
      packageComponents: normalizePackageComponentMoney(data.packageComponents),
      packageComponentsBaseline: data.packageComponentsBaseline ?? [],
    } : {}),
    details: buildTypeDetails(data, opts?.status === "DRAFT"),
    ...(offerIsClass(productType) ? { classContent: buildClassContentInput(data) } : {}),
    // PARTY_SERVICE/PARTY_PACKAGE: filterable party fields → Offer columns (single-write)
    ...(buildPartyFilterColumns(data) ?? {}),
    // Camp/accommodation-поля — только для лагерей; данные скрытых шагов
    // других типов в payload не попадают
    ...(data.offerWizardType === "CAMP" ? buildCampFieldsForCreate(data) : {}),
  };

  return base;
}

function buildTypeDetails(
  data: OfferFormData,
  includeClassPricingDraft = false,
): Record<string, unknown> | undefined {
  if (data.productType === "PLACE_VISIT") {
    const { entryModel, amenities } = data.placeVisitDetails;
    const result: Record<string, unknown> = {};
    if (entryModel != null) result.entryModel = entryModel;
    if (amenities.length > 0) result.amenities = amenities;
    return Object.keys(result).length > 0 ? result : undefined;
  }
  if (
    data.productType === "ONE_TIME_ACTIVITY" ||
    data.productType === "REGULAR_ACTIVITY"
  ) {
    const result: Record<string, unknown> = {};
    if (data.classDuration) result.duration = data.classDuration;
    if (data.classGroupSize) result.groupSize = data.classGroupSize;
    if (data.classFormat != null) result.format = data.classFormat;
    const { ownSection, parentPresence, whatToBring, features } = data.classConditions;
    // Пустой текст сохраняем: в черновике «Свой вариант» уже выбран, но ещё не подписан.
    if (ownSection !== null) result.ownSection = ownSection.trim();
    if (parentPresence) result.parentPresence = parentPresence;
    if (whatToBring.trim()) result.whatToBring = whatToBring.trim();
    if (features.length > 0) result.features = features;
    if (includeClassPricingDraft && data.productType === "REGULAR_ACTIVITY") {
      result.classPricingDraft = data.schedule.classSchedule.groups;
    }
    return Object.keys(result).length > 0 ? result : undefined;
  }
  if (data.productType === "PARTY_SERVICE" || data.productType === "PARTY_PACKAGE") {
    const bd = data.birthdayDetails;
    const result: Record<string, unknown> = {};
    if (bd.durationMinutes != null) result.durationMinutes = bd.durationMinutes;
    if (data.productType === "PARTY_SERVICE" && data.partyCategory === "DECOR" && bd.mountMinutes != null) {
      result.mountMinutes = bd.mountMinutes;
    }
    if (data.productType === "PARTY_SERVICE") {
      const fields = sanitizePartyCategoryFields(data.partyCategory, bd.categoryFields);
      if (Object.keys(fields).length > 0) result.categoryFields = fields;
    }
    if (bd.program.trim()) result.program = bd.program.trim();
    if (bd.included.trim()) result.included = bd.included.trim();
    if (bd.note.trim()) result.note = bd.note.trim();
    if (bd.prepaymentTerms?.trim()) result.prepaymentTerms = bd.prepaymentTerms.trim();
    if (bd.cancellationTerms?.trim()) result.cancellationTerms = bd.cancellationTerms.trim();
    if (data.productType === "PARTY_PACKAGE" && data.packageComponents === undefined && (bd.includedCategories?.length ?? 0) > 0) {
      result.includedCategories = bd.includedCategories;
    }
    return Object.keys(result).length > 0 ? result : undefined;
  }
  return undefined;
}

/** Filterable party columns → Offer (single-write). PACKAGE has no single category (composition deferred to Phase 4). */
function buildPartyFilterColumns(data: OfferFormData): Record<string, unknown> | undefined {
  if (data.productType === "PARTY_SERVICE") {
    return {
      category: data.partyCategory ?? undefined,
      partyLocationType: data.birthdayDetails.locationType ?? undefined,
      minChildren: data.birthdayDetails.minChildren ?? undefined,
      maxChildren: data.birthdayDetails.maxChildren ?? undefined,
      occasions: data.occasions,
    };
  }
  if (data.productType === "PARTY_PACKAGE") {
    return {
      category: null,
      partyLocationType: data.birthdayDetails.locationType ?? undefined,
      minChildren: data.birthdayDetails.minChildren ?? undefined,
      maxChildren: data.birthdayDetails.maxChildren ?? undefined,
      occasions: data.occasions,
    };
  }
  return undefined;
}

function buildCampFieldsForCreate(data: OfferFormData) {
  return {
    campProgramType: data.campProgramType || undefined,
    campSessions: sortCampSessions(data.campSessions).map((s, i) => ({
      ...s,
      sortOrder: i,
    })),
    campSessionDuration: data.campSessionDuration?.trim() || undefined,
    campStayDuration: data.campStayDuration?.trim() || undefined,
    campPlacesCount: data.campPlacesCount ?? undefined,
    campGroupSize: data.campGroupSize ?? undefined,
    campDaySchedule: data.campDaySchedule?.trim() || undefined,
    campCanSelectDays: data.campCanSelectDays,
    campHasExtendedCare: data.campHasExtendedCare,
    accommodationProvided: data.accommodationProvided,
    accommodationType: data.accommodationType || undefined,
    accommodationAddress: data.accommodationAddress.trim() || undefined,
    accommodationRooms: data.accommodationRooms.trim() || undefined,
    campIncludedMeals:
      data.campIncludedMeals.length > 0 ? data.campIncludedMeals : undefined,
    campSafetyInfo: data.campSafetyInfo.trim() || undefined,
    campMedicalInfo: data.campMedicalInfo.trim() || undefined,
    accommodationConditions: data.accommodationConditions?.trim() || undefined,
    mealInfo: data.mealInfo?.trim() || undefined,
    transferInfo: data.transferInfo?.trim() || undefined,
    whatToBring: data.whatToBring?.trim() || undefined,
  };
}

/** Тип сменился с CAMP: явные null затирают зависшие camp-данные в БД */
const CAMP_FIELDS_WIPE = {
  campProgramType: null,
  campSessions: null,
  campSessionDuration: null,
  campStayDuration: null,
  campPlacesCount: null,
  campGroupSize: null,
  campDaySchedule: null,
  campCanSelectDays: false,
  campHasExtendedCare: false,
  accommodationProvided: false,
  accommodationType: null,
  accommodationAddress: null,
  accommodationRooms: null,
  campIncludedMeals: null,
  campSafetyInfo: null,
  campMedicalInfo: null,
  accommodationConditions: null,
  mealInfo: null,
  transferInfo: null,
  whatToBring: null,
} as const;

/** PATCH /api/business/offers/[id] — matches updateOfferSchema */
export function buildOfferUpdatePayload(
  data: OfferFormData,
  opts?: {
    status?: "DRAFT" | "PENDING" | "PUBLISHED";
    wizardCompletedSteps?: string[];
    /** Новый мастер: отправлять шаг «Расписание». Старый мастер расписание не трогает. */
    includeSchedule?: boolean;
    previousSchedule?: OfferScheduleForm;
    /** `classDuration` исходной формы: смена длительности пересчитывает концы занятий. */
    previousClassDuration?: string;
    /**
     * Форма подставляет старому предложению формат и возраст групп. Пока автор их не менял, не отправляем:
     * иначе правка цены опубликованного занятия уходила бы на модерацию.
     */
    classContentUnchanged?: boolean;
    /** Save unfinished group pricing only for an existing DRAFT offer. */
    preserveClassPricingDraft?: boolean;
  }
) {
  // Group tariffs are the source of truth for regular classes.
  // The legacy offer price is only the lowest-price catalog projection.
  const regularTariffPrices = data.productType === "REGULAR_ACTIVITY"
    ? data.schedule.classSchedule.groups.flatMap((group) => (group.tariffs ?? [])
        .map((tariff) => parsePrice(tariff.price))
        .filter((price): price is number => price !== null && Number.isFinite(price)))
    : [];
  const regularLowestPrice = regularTariffPrices.length ? Math.min(...regularTariffPrices) : null;
  // Party offers convert money strictly; invalid input is never sent as a parseFloat prefix.
  const toApiPrice = usesPartyStrictMoney(data.productType) ? partyMoneyToNumber : parsePrice;
  const pricingMode = regularLowestPrice !== null ? "SINGLE" : data.pricingMode === "multiple" ? "MULTIPLE" : "SINGLE";
  const ages = ageGroupsToMonths(data.ageGroups);
  const accessFields = deriveOfferApiFieldsFromPublicationAccess(
    data.publicationAccess,
    data,
  );
  const productType = inferProductTypeFromForm(data);
  const requestedPlacements = inferRequestedPlacementsFromForm(data, productType);

  const payload: Record<string, unknown> = {
    // null снимает место: разрешено только занятию целиком онлайн.
    selectedPlace: data.placeId ? { id: data.placeId } : classMayOmitPlace(data) ? null : undefined,
    title: data.title.trim() || "Новое предложение",
    shortDescription: data.shortDescription.trim() || "—",
    description: data.description?.trim() || "",
    venuePitch: data.venuePitch?.trim() || null,
    visitorNote: data.visitorNote?.trim() || null,
    ageMinMonths: data.agePolicy === "SPECIFIC" ? ages.ageMinMonths ?? null : null,
    ageMaxMonths: data.agePolicy === "SPECIFIC" ? ages.ageMaxMonths ?? null : null,
    agePolicy: data.agePolicy,
    coverImage: data.coverImage ?? undefined,
    videoUrl: data.videoUrl?.trim() || undefined,
    priceCaption:
      data.offerWizardType === "CAMP"
        ? undefined
        : data.priceCaption?.trim() || undefined,
    promotionDetails:
      data.offerWizardType === "CAMP"
        ? undefined
        : data.promotionDetails?.trim() || undefined,
    promotionalOffer:
      data.offerWizardType === "CAMP"
        ? undefined
        : createExcerpt(data.promotionDetails, 120) || undefined,
    pricingMode,
    singlePrice:
      data.offerWizardType === "CAMP" ? undefined : (regularLowestPrice ?? toApiPrice(data.singlePrice)),
    singlePriceLabel:
      data.offerWizardType === "CAMP"
        ? undefined
        : richTextToLegacyPriceText(data.priceCaption),
    pricingOptions:
      data.offerWizardType === "CAMP" || regularLowestPrice !== null
        ? []
        : data.pricingOptions.map((o) => ({
            title: o.title.trim(),
            price: toApiPrice(o.price) ?? 0,
            oldPrice: o.oldPrice ? toApiPrice(o.oldPrice) : undefined,
            description: o.description?.trim() || undefined,
          })),
    ctaType: accessFields.ctaType,
    phone: accessFields.phone,
    website: accessFields.website,
    bookingInstructions: accessFields.bookingInstructions,
    contactSource: data.contactSource,
    contactPhone: data.phone.trim() || undefined,
    contactPhoneLabel: data.phoneLabel?.trim() || null,
    contactPhone2: data.phone2?.trim() || null,
    contactPhone2Label: data.phone2Label?.trim() || null,
    contactPhone3: data.phone3?.trim() || null,
    contactPhone3Label: data.phone3Label?.trim() || null,
    contactWebsite: data.website.trim() || undefined,
    contactSocialLinks: data.socialLinks
      .filter((link) => link.url.trim().length > 0)
      .map((link) => ({
        id: link.id,
        network: link.network,
        url: link.url.trim(),
      })),
    discoverySignalIds: data.signalIds,
    classChipSlugs: data.classChipSlugs,
    categoryIds: data.categoryIds,
    interestSlugs: data.interestSlugs,
    ...(opts?.includeSchedule ? { schedule: opts.preserveClassPricingDraft
      ? draftSafeSchedule(opts.previousSchedule
        ? buildChangedScheduleInput(data.schedule, opts.previousSchedule, productType, data.classDuration, opts.previousClassDuration)
        : buildScheduleInput(data.schedule, productType, data.classDuration))
      : opts.previousSchedule
        ? buildChangedScheduleInput(data.schedule, opts.previousSchedule, productType, data.classDuration, opts.previousClassDuration)
        : buildScheduleInput(data.schedule, productType, data.classDuration) } : {}),
    gallery: data.gallery ?? [],
    productType,
    requestedPlacements,
    ...(productType === "PARTY_PACKAGE" && data.pricingMode !== "multiple" ? { partyPriceMode: data.partyPriceMode ?? "EXACT" } : {}),
    ...(productType === "PARTY_PACKAGE" && data.packageComponents !== undefined ? {
      packageComponents: normalizePackageComponentMoney(data.packageComponents),
      packageComponentsBaseline: data.packageComponentsBaseline ?? [],
    } : {}),
    details: buildTypeDetails(data, opts?.preserveClassPricingDraft === true),
    ...(offerIsClass(productType) && !opts?.classContentUnchanged ? { classContent: buildClassContentInput(data) } : {}),
    // PARTY_SERVICE/PARTY_PACKAGE: filterable party fields → Offer columns (single-write)
    ...(buildPartyFilterColumns(data) ?? {}),
    // CAMP — camp/accommodation-данные; иначе явные null (затирание в БД)
    ...(data.offerWizardType === "CAMP"
      ? buildCampFieldsForCreate(data)
      : CAMP_FIELDS_WIPE),
  };

  if (opts?.status) {
    payload.status = opts.status;
  }

  if (opts?.wizardCompletedSteps) {
    payload.wizardCompletedSteps = opts.wizardCompletedSteps;
  }

  return payload;
}

type OfferOpeningHoursRow = {
  mode: OpeningHoursData["mode"];
  timezone?: string | null;
  note?: string | null;
  rules: Array<{
    dayOfWeek: OpeningHoursData["rules"][number]["dayOfWeek"];
    isOpen: boolean;
    allDay: boolean;
    intervals: Array<{ startTime: string; endTime: string; sortOrder?: number }>;
  }>;
  exceptions?: Array<{ date: string; isClosed: boolean; allDay: boolean }>;
};

/** Расписание формы из строки оффера. Прежние режимы записи остаются как есть (`legacyBookingMode`). */
function scheduleFromOffer(offer: {
  classGroups?: Array<{ id: string; title: string; tariffs: Array<{ id: string; kind?: ClassTariffKind | null; title: string; price: string; unit: string; periodDays: number | null; visitsCount?: number | null; active: boolean }> }>;
  productType?: OfferProductType | null;
  bookingEnabled?: boolean | null;
  bookingMode?: string | null;
  inheritPlaceOpeningHours?: boolean | null;
  openingHours?: OfferOpeningHoursRow | null;
  offerBooking?: OfferBookingRow | null;
  sessions?: Array<{ startAt: Date | string; capacity?: number | null }> | null;
}): OfferScheduleForm {
  const base = defaultOfferSchedule();
  const { method, legacy } = bookingMethodFromColumns(offer);
  const own = offer.openingHours ?? null;
  const hours: OpeningHoursData = own
    ? {
        mode: own.mode,
        timezone: own.timezone || "Europe/Minsk",
        note: own.note || undefined,
        rules: defaultOfferHours().rules.map((empty) => {
          const rule = own.rules.find((item) => item.dayOfWeek === empty.dayOfWeek);
          return rule
            ? {
                dayOfWeek: rule.dayOfWeek,
                isOpen: rule.isOpen,
                allDay: rule.allDay,
                intervals: [...rule.intervals]
                  .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
                  .map(({ startTime, endTime }) => ({ startTime, endTime })),
              }
            : empty;
        }),
      }
    : base.hours;
  return {
    ...base,
    bookingMethod: method,
    legacyBookingMode: legacy,
    externalKind: offer.offerBooking?.externalKind ?? "WEBSITE",
    externalUrl: offer.offerBooking?.externalUrl ?? "",
    // Свой график — только если оффер его не наследует от места и он реально есть.
    hoursSource: own && offer.inheritPlaceOpeningHours === false ? "own" : "place",
    hours,
    ...(offerIsClass(offer.productType) ? classScheduleFromOffer(offer) : {
      closedDates: normalizeClosedDates(
        (own?.exceptions ?? []).filter((item) => item.isClosed && item.allDay).map((item) => item.date),
      ),
    }),
  };
}

type OfferBookingRow = {
  externalKind?: "WEBSITE" | "TICKETS" | null;
  externalUrl?: string | null;
  scheduleKind?: string | null;
  timezone?: string | null;
  rules?: Array<{
    weekday: number;
    startMinutes: number;
    endMinutes?: number;
    classGroupId?: string | null;
    capacity: number | null;
    validFrom?: Date | string | null;
    validTo?: Date | string | null;
  }>;
  exceptions?: Array<{ date: Date | string }>;
};

const dateKeyOf = (value: Date | string) => (typeof value === "string" ? value : value.toISOString()).slice(0, 10);

/** Занятия: группы/даты и закрытые дни из OfferScheduleRule/Session/Exception. */
function classScheduleFromOffer(offer: {
  classGroups?: Array<{ id: string; title: string; tariffs: Array<{ id: string; kind?: ClassTariffKind | null; title: string; price: string; unit: string; periodDays: number | null; visitsCount?: number | null; active: boolean }> }>;
  productType?: OfferProductType | null;
  offerBooking?: OfferBookingRow | null;
  sessions?: Array<{ startAt: Date | string; capacity?: number | null }> | null;
}): Pick<OfferScheduleForm, "closedDates" | "classSchedule"> {
  const booking = offer.offerBooking;
  const classSchedule = defaultClassSchedule();
  if (offer.productType === "REGULAR_ACTIVITY" && booking?.rules?.length) {
    Object.assign(classSchedule, groupsFromRules(booking.rules));
    classSchedule.groups = classSchedule.groups.map((group) => ({
      ...group,
      title: offer.classGroups?.find((item) => item.id === group.id)?.title,
      tariffs: offer.classGroups?.find((item) => item.id === group.id)?.tariffs
        .filter((item) => item.active)
        .map(({ id, kind, title, price, unit, periodDays, visitsCount }) => ({ id, kind: kind ?? null, title, price, unit, periodDays, visitsCount: visitsCount ?? null })) ?? [],
    }));
  }
  if (offer.productType === "ONE_TIME_ACTIVITY" && offer.sessions?.length) {
    const timezone = booking?.timezone || "Europe/Minsk";
    classSchedule.dates = offer.sessions.map((session) => {
      const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: timezone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }).formatToParts(new Date(session.startAt));
      const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "00";
      return {
        id: `session:${new Date(session.startAt).toISOString()}`,
        date: `${part("year")}-${part("month")}-${part("day")}`,
        time: `${part("hour")}:${part("minute")}`,
        seats: session.capacity ? String(session.capacity) : "",
      };
    });
  }
  return {
    classSchedule,
    closedDates: normalizeClosedDates((booking?.exceptions ?? []).map((item) => dateKeyOf(item.date))),
  };
}

/** Map Prisma offer row to wizard form (fields stored in DB only). */
export function mapOfferToFormData(offer: {
  components?: Array<{ id: string; title: string; category: import("./types").PartyCategory; isOptional?: boolean; addon?: import("@/lib/birthday/packageAddonConfiguration").PackageAddonConfiguration; removalPolicy: import("./types").PackageComponentFormRow["removalPolicy"]; removalCreditByn: unknown }>;
  packageComponentsBaseline?: Array<{ id: string; title: string; category: import("./types").PartyCategory; isOptional?: boolean; addon?: import("@/lib/birthday/packageAddonConfiguration").PackageAddonConfiguration; removalPolicy: import("./types").PackageComponentFormRow["removalPolicy"]; removalCreditByn: unknown }>;
  classGroups?: Array<{ id: string; title: string; tariffs: Array<{ id: string; kind?: ClassTariffKind | null; title: string; price: string; unit: string; periodDays: number | null; active: boolean }> }>;
  placeId?: string | null;
  place?: { title?: string | null } | null;
  kind: OfferKind;
  productType?: OfferProductType | null;
  placements?: Array<{ key: OfferPlacementKey; status?: OfferPlacementStatus | null }> | null;
  title: string;
  description: string | null;
  venuePitch?: string | null;
  visitorNote?: string | null;
  coverImage: string | null;
  classFormat?: import("@prisma/client").ActivityFormat | null;
  classOnlinePlatform?: string | null;
  classLanguages?: string[];
  classDirections?: string[];
  classAgeGroups?: string[];
  classGroupProfiles?: unknown;
  classTeachers?: unknown;
  galleryImages?: unknown; // JsonValue from Prisma
  videoUrl?: string | null;
  priceCaption?: string | null;
  promotionDetails?: string | null;
  promotionalOffer?: string | null;
  priceFrom: number | null;
  priceMode?: "FREE" | "EXACT" | "FROM" | "RANGE" | "NONE" | "UNKNOWN" | "ON_REQUEST";
  priceItems?: unknown;
  priceText: string | null;
  ageMinMonths: number | null;
  ageMaxMonths: number | null;
  agePolicy: import("@prisma/client").AgePolicy;
  discoverySignalIds?: string[];
  classChipSlugs?: string[];
  categoryLinks?: Array<{ categoryId: string; sortOrder: number }> | null;
  interestSlugs?: string[] | null;
  // Camp fields
  campProgramType?: string | null;
  campSessions?: unknown;
  campSessionDuration?: string | null;
  campStayDuration?: string | null;
  campPlacesCount?: number | null;
  campGroupSize?: number | null;
  campDaySchedule?: string | null;
  campCanSelectDays?: boolean;
  campHasExtendedCare?: boolean;
  // Accommodation fields
  accommodationProvided?: boolean;
  accommodationType?: string | null;
  accommodationAddress?: string | null;
  accommodationRooms?: string | null;
  campIncludedMeals?: unknown;
  campSafetyInfo?: string | null;
  campMedicalInfo?: string | null;
  accommodationConditions?: string | null;
  mealInfo?: string | null;
  transferInfo?: string | null;
  whatToBring?: string | null;
  contactSource?: string | null;
  contactPhone?: string | null;
  contactPhoneLabel?: string | null;
  contactPhone2?: string | null;
  contactPhone2Label?: string | null;
  contactPhone3?: string | null;
  contactPhone3Label?: string | null;
  contactWebsite?: string | null;
  bookingEnabled?: boolean | null;
  bookingMode?: "NONE" | "REQUEST_ONLY" | "EXTERNAL" | "USE_PUBLICATION_DATES" | "USE_PUBLICATION_SLOTS" | null;
  bookingPhone?: string | null;
  bookingNote?: string | null;
  inheritPlaceOpeningHours?: boolean | null;
  openingHours?: OfferOpeningHoursRow | null;
  offerBooking?: OfferBookingRow | null;
  sessions?: Array<{ startAt: Date | string; capacity?: number | null }> | null;
  contactSocialLinks?: unknown;
  details?: unknown;
  status?: OfferStatus;
  // Phase 3b-1 party-filter columns (PARTY_SERVICE canon)
  category?: PartyCategory | null;
  partyLocationType?: BirthdayLocationType | null;
  minChildren?: number | null;
  maxChildren?: number | null;
  occasions?: PartyOccasion[];
  faqItems?: unknown;
}): OfferFormData {
  const defaults = getDefaultFormData(offer.placeId ?? null);

  const campSessions = normalizeCampSessionsFromDb(offer.campSessions);

  // Parse gallery images from JSON
  let gallery: string[] = [];
  if (offer.galleryImages) {
    try {
      if (Array.isArray(offer.galleryImages)) {
        gallery = offer.galleryImages;
      } else if (typeof offer.galleryImages === "string") {
        gallery = JSON.parse(offer.galleryImages);
      }
    } catch {
      gallery = [];
    }
  }

  const inferredWizardType = inferOfferWizardTypeFromOffer(offer);
  const isCamp = inferredWizardType === "CAMP";
  const productType = inferProductTypeFromOffer(offer);
  const isPartyService = productType === "PARTY_SERVICE";
  const isPartyPackage = productType === "PARTY_PACKAGE";
  // PARTY_PACKAGE shares the same Offer columns + details shape as PARTY_SERVICE (category stays null for PACKAGE).
  const usesPartyColumns = isPartyService || isPartyPackage;
  const serviceDetails = usesPartyColumns ? parseServiceDetailsFromDb(offer.details) : null;
  const requestedPlacements = parsePlacementKeyArray(offer.placements);
  const placementStatuses = parsePlacementStatusMap(offer.placements);
  const legacyCtaFields = inferLegacyOfferCtaFields(offer);
  const draftClassGroups = productType === "REGULAR_ACTIVITY" && offer.status === "DRAFT"
    ? classPricingDraftFromDetails(offer.details)
    : null;
  const savedSchedule = scheduleFromOffer(offer);
  const restoredSchedule = draftClassGroups === null ? savedSchedule : {
    ...savedSchedule,
    classSchedule: { ...savedSchedule.classSchedule, groups: draftClassGroups },
  };
  const socialLinks = Array.isArray(offer.contactSocialLinks)
    ? offer.contactSocialLinks
        .filter(
          (item): item is { id?: string; network?: string; url?: string } =>
            typeof item === "object" && item !== null,
        )
        .map((item, index) => {
          const network: OfferFormData["socialLinks"][number]["network"] =
            item.network === "instagram" ||
            item.network === "telegram" ||
            item.network === "tiktok" ||
            item.network === "youtube" ||
            item.network === "other"
              ? item.network
              : "instagram";
          return {
            id: typeof item.id === "string" && item.id.trim() ? item.id : `offer-social-${index}`,
            network,
            url: typeof item.url === "string" ? item.url : "",
          };
        })
        .filter((item) => item.url.trim().length > 0)
    : [];

  const componentRows = (rows: typeof offer.components) => rows?.map(row => ({
    id: row.id, title: row.title, category: row.category, removalPolicy: row.removalPolicy,
    removalCreditByn: row.removalCreditByn == null ? null : Number(String(row.removalCreditByn)).toFixed(2),
    ...(row.isOptional ? { isOptional: true as const } : {}),
    ...(row.isOptional && row.addon ? { addon: row.addon } : {}),
  }));
  // A package saved with a zero exact/«от» price before «Бесплатно» existed opens as FREE.
  const legacyZeroPackagePrice = isPartyPackage && usesPartyStrictMoney(productType) &&
    (offer.priceMode === "EXACT" || offer.priceMode === "FROM") && offer.priceFrom === 0;
  return {
    ...defaults,
    partyPriceMode: usesPartyColumns ? (legacyZeroPackagePrice ? "FREE" : offer.priceMode ?? "UNKNOWN") : undefined,
    packageComponents: isPartyPackage ? [
      ...(componentRows(offer.components) ?? []),
      ...(serviceDetails?.includedCategories ?? []).filter(category =>
        !offer.components?.some(row => row.category === category && !row.isOptional)).map(category => ({
          title: category, category, removalPolicy: null, removalCreditByn: null,
        })),
    ] : undefined,
    packageComponentsBaseline: componentRows(offer.packageComponentsBaseline ?? offer.components),
    offerWizardType: inferredWizardType,
    productType,
    requestedPlacements: ensurePrimaryPlacements(requestedPlacements, productType),
    placementStatuses,
    // birthdayDetails: PARTY_SERVICE/PARTY_PACKAGE canon lives on Offer columns/details JSON;
    // the plain BIRTHDAY-checkbox case (non-party types) has no extra fields to persist.
    birthdayDetails: {
      locationType: usesPartyColumns ? (offer.partyLocationType ?? null) : null,
      durationMinutes: usesPartyColumns ? (serviceDetails?.durationMinutes ?? null) : null,
      mountMinutes: usesPartyColumns ? (serviceDetails?.mountMinutes ?? null) : null,
      categoryFields: isPartyService ? sanitizePartyCategoryFields(offer.category, serviceDetails?.categoryFields) : {},
      minChildren: usesPartyColumns ? (offer.minChildren ?? null) : null,
      maxChildren: usesPartyColumns ? (offer.maxChildren ?? null) : null,
      included: usesPartyColumns ? (serviceDetails?.included ?? "") : "",
      program: usesPartyColumns ? (serviceDetails?.program ?? "") : "",
      note: usesPartyColumns ? (serviceDetails?.note ?? "") : "",
      includedCategories: isPartyPackage ? (serviceDetails?.includedCategories ?? []) : [],
      prepaymentTerms: usesPartyColumns ? (serviceDetails?.prepaymentTerms ?? "") : "",
      cancellationTerms: usesPartyColumns ? (serviceDetails?.cancellationTerms ?? "") : "",
    },
    // PARTY_SERVICE only: partyCategory from canon Offer.category. PARTY_PACKAGE has no single category.
    partyCategory: isPartyService ? (offer.category ?? null) : null,
    occasions: usesPartyColumns ? (offer.occasions ?? []) : [],
    offerKind:
      productType === "PARTY_PACKAGE"
        ? "birthday"
        : isCamp || offer.kind === "EVENT"
          ? "course"
          : "service",
    durationType:
      productType === "REGULAR_ACTIVITY"
        ? "recurring"
        : isCamp
          ? "camp"
          : offer.kind === "EVENT"
            ? "single"
            : null,
    campProgramType: parseCampProgramTypeFromDb(offer.campProgramType),
    placeId: offer.placeId ?? null,
    placeTitle: offer.place?.title ?? "",
    title: offer.title,
    shortDescription: shortDescriptionFromDescription(offer.description),
    description: normalizeRichTextEditorValue(offer.description),
    venuePitch: offer.venuePitch ?? "",
    visitorNote: offer.visitorNote ?? "",
    ageGroups: monthsToAgeGroups(offer.ageMinMonths, offer.ageMaxMonths),
    agePolicy: offer.agePolicy,
    coverImage: offer.coverImage,
    gallery,
    videoUrl: offer.videoUrl ?? null,
    priceCaption: isCamp
      ? ""
      : offer.priceCaption
        ? normalizeRichTextCurrency(offer.priceCaption)
        : offer.priceText
          ? plainTextToRichTextHtml(normalizeRichTextCurrency(offer.priceText))
          : "",
    promotionDetails: isCamp
      ? ""
      : offer.promotionDetails
        ? normalizeRichTextCurrency(offer.promotionDetails)
        : offer.promotionalOffer
          ? plainTextToRichTextHtml(normalizeRichTextCurrency(offer.promotionalOffer))
          : "",
    pricingMode: offer.priceMode === "RANGE" && Array.isArray(offer.priceItems) ? "multiple" : "single",
    singlePrice: offer.priceFrom != null && !legacyZeroPackagePrice ? String(offer.priceFrom) : "",
    singleCurrency: "BYN",
    pricingOptions: Array.isArray(offer.priceItems)
      ? offer.priceItems.flatMap((item, index) => {
          if (!item || typeof item !== "object") return [];
          const row = item as Record<string, unknown>;
          if (typeof row.price !== "number" || !Number.isFinite(row.price)) return [];
          return [{
            id: typeof row.id === "string" ? row.id : `persisted-price-${index}`,
            title: typeof row.title === "string" ? row.title : "Тариф",
            price: String(row.price),
            oldPrice: typeof row.oldPrice === "number" ? String(row.oldPrice) : undefined,
            description: typeof row.description === "string" ? row.description : "",
          }];
        })
      : [],
    contactSource: offer.contactSource === "place" ? "place" : "manual",
    phone: offer.contactPhone ?? "",
    phoneLabel: offer.contactPhoneLabel ?? null,
    phone2: offer.contactPhone2 ?? null,
    phone2Label: offer.contactPhone2Label ?? null,
    phone3: offer.contactPhone3 ?? null,
    phone3Label: offer.contactPhone3Label ?? null,
    website: offer.contactWebsite ?? "",
    socialLinks,
    faqItems: normalizeFaqItems(offer.faqItems),
    ...legacyCtaFields,
    signalIds: offer.discoverySignalIds ?? [],
    classChipSlugs: offer.classChipSlugs ?? [],
    interestSlugs: offer.interestSlugs ?? [],
    schedule: restoredSchedule,
    categoryIds: [...(offer.categoryLinks ?? [])]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((link) => link.categoryId),
    placeVisitDetails: parsePlaceVisitDetailsFromDb(offer.details),
    ...(productType === "ONE_TIME_ACTIVITY" || productType === "REGULAR_ACTIVITY"
      ? {
          ...parseActivityDetailsFromDb(offer.details),
          classContent: classContentFromOffer(
            offer,
            restoredSchedule.classSchedule.groups.map((group) => group.id),
            monthsToAgeGroups(offer.ageMinMonths, offer.ageMaxMonths),
          ),
        }
      : {}),
    // Camp fields
    campSessions: campSessions.map((session) => ({
      ...session,
      description: normalizeRichTextEditorValue(session.description),
      promotionDetails: normalizeRichTextEditorValue(session.promotionDetails),
    })),
    campSessionDuration: offer.campSessionDuration ?? "",
    campStayDuration: offer.campStayDuration ?? "",
    campPlacesCount: offer.campPlacesCount ?? null,
    campGroupSize: offer.campGroupSize ?? null,
    campDaySchedule: normalizeRichTextEditorValue(offer.campDaySchedule),
    campCanSelectDays: offer.campCanSelectDays ?? false,
    campHasExtendedCare: offer.campHasExtendedCare ?? false,
    // Accommodation fields
    accommodationProvided: offer.accommodationProvided ?? false,
    accommodationType: parseCampLodgingTypeFromDb(offer.accommodationType),
    accommodationAddress: offer.accommodationAddress ?? "",
    accommodationRooms: normalizeRichTextEditorValue(offer.accommodationRooms),
    accommodationConditions: normalizeRichTextEditorValue(offer.accommodationConditions),
    campIncludedMeals: normalizeCampMealsFromDb(offer.campIncludedMeals),
    mealInfo: offer.mealInfo ?? "",
    transferInfo: offer.transferInfo ?? "",
    whatToBring: normalizeRichTextEditorValue(offer.whatToBring),
    campSafetyInfo: normalizeRichTextEditorValue(offer.campSafetyInfo),
    campMedicalInfo: normalizeRichTextEditorValue(offer.campMedicalInfo),
  };
}
