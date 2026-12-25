import { assertOfferPublicationQuota, OfferPublicationQuotaError } from "@/server/offers/offerPublicationQuota";
import { packageComponentInputSchema, PackageComponentsError, componentRows, savePackageComponents, validatePackageCredits } from "@/server/offers/packageComponents";
import { sanitizePartyCategoryFields } from "@/lib/offers/partyCategoryDetails";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/server";
import prisma from "@/lib/prisma";
import { z } from "zod";
import { AgePolicy, Prisma } from "@prisma/client";
import { normalizeAgePolicy } from "@/lib/age/agePolicy";
import { canPublishContentDirectly } from "@/lib/auth/businessContentAccess";
import { canManagePlaceAsync } from "@/lib/auth/placeAccess";
import { assignOfferSlugIfMissing } from "@/lib/slug/offerSlugService";
import { liveOfferComparableOverlay } from "@/lib/offers/offerLiveComparable";
import { isValidOfferPhone } from "@/lib/offers/offerPhone";
import { formatPriceFrom } from "@/lib/formatters/format-price";
import { getCampSessionPriceValues } from "@/lib/offers/campPricing";
import { normalizePublicationPrice } from "@/domain/pricing/normalizedPrice";
import { ensurePublishedOfferHasSlug } from "@/lib/slug/publishSlugGuards";
import { createPublishTimer, runAfterPublishResponse } from "@/server/utils/publishPipeline";
import { syncOfferHomeStoryPlacements } from "@/server/stories/homeStoryItems";
import {
  campMealKeySchema,
  campProgramTypeSchema,
  campSessionEntrySchema,
  offerWizardStepKeySchema,
} from "@/lib/business/offerCampApiSchemas";
import {
  inferOfferProductType,
  mapProductTypeToLegacyKind,
} from "@/lib/offers/offerPersistenceCompatibility";
import { checkInterestSlugs } from "@/lib/offers/offerInterests";
import { classContentInputSchema, classContentOfferColumns } from "@/lib/offers/offerClassContent";
import { OfferCategoriesError, syncOfferCategories } from "@/server/offers/offerCategories";
import { syncOfferPersistenceLayer } from "@/server/offers/offerPersistence";
import { approveRequestedBirthdayPlacementInTx } from "@/server/offers/birthdayPlacementModeration";
import { projectCampSessions } from "@/server/offers/campSessionProjection";
import { offerScheduleInputSchema } from "@/lib/offers/offerSchedule";
import {
  OfferExternalUrlRequiresModerationError,
  OfferScheduleValidationError,
  applyOfferSchedule,
  assertScheduleValid,
  scheduleOfferColumns,
  snapshotOfferSchedule,
} from "@/server/offers/offerSchedule.service";
import { syncOfferMediaUsage } from "@/server/services/media/media-usage.service";
import { normalizeFaqItems } from "@/lib/faq/faqItems";
import { formatZodErrorResponse } from "@/lib/validation/zodErrorResponse";
import { PartyOfferMoneyError, assertPartyOfferPayloadMoney, assertPartyOfferSubmittablePrice } from "@/lib/offers/partyOfferMoney";
import { HALL_COVER_REQUIRED_ERROR, PartyOfferMediaError, assertPartyOfferPayloadMedia, assertPartyOfferSubmittableMedia, partyOfferRequiresHallCovers } from "@/lib/offers/partyOfferMedia";
import { shouldRejectUnlinkedPlaceForOfferMutation } from "@/lib/offers/offerLinkedBusinessAccess";
import { notifyAdminsPublicationSubmitted } from "@/server/services/notification.service";
import { offerOperationalVersion } from "@/lib/offers/offerOperationalVersion";
import { buildRevisionProposal } from "@/lib/offers/offerRevisionPayload";
import { savePendingOfferRevision } from "@/server/offers/offerRevision.service";
import { offerAccessTarget } from "@/lib/offers/offerOwner";
import { offerMayOmitPlace, offerStatusRequiresPlace } from "@/lib/offers/offerPlaceRequirement";
import {
  OFFER_PUBLISHED_REQUIRES_MODERATION_CODE,
  collectChangedOfferColumns,
  buildModerationNoticeMessage,
  decidePublishedOfferEdit,
  mergeCampSessionsForPublished,
  offerValuesEqual,
} from "@/lib/offers/offerPublishedEditGate";
import {
  assertContentLifecycleOperationAllowed,
  isContentLifecycleOperationError,
  lifecycleErrorResponsePayload,
} from "@/server/services/contentLifecycleOperation.service";

const offerProductTypeSchema = z.enum([
  "PLACE_VISIT",
  "ONE_TIME_ACTIVITY",
  "REGULAR_ACTIVITY",
  "CAMP",
  "PARTY_SERVICE",
  "PARTY_PACKAGE",
]);

const offerPlacementKeySchema = z.enum([
  "WHERE_TO_GO",
  "CLASSES",
  "CAMPS",
  "BIRTHDAY",
]);

const partyLocationTypeSchema = z.enum(["ON_SITE", "OFF_SITE", "BOTH"]);

const partyCategorySchema = z.enum([
  "VENUE", "ANIMATOR", "SHOW", "MASTER_CLASS", "CAKE", "FOOD", "DECOR", "PHOTO", "PROGRAM", "OTHER",
]);

const partyOccasionSchema = z.enum(["BIRTHDAY", "GRADUATION"]);

const updateOfferSchema = z.object({
  /** `null` — занятие только онлайн без места. */
  selectedPlace: z.object({
    id: z.string(),
  }).nullable().optional(),
  title: z.string().min(1).optional(),
  shortDescription: z.string().min(1).optional(),
  description: z.string().optional(),
  venuePitch: z.string().max(140).nullable().optional(),
  visitorNote: z.string().max(160).nullable().optional(),
  agePolicy: z.nativeEnum(AgePolicy).optional(),
  ageMinMonths: z.number().nullable().optional(),
  ageMaxMonths: z.number().nullable().optional(),
  coverImage: z.string().optional(),
  gallery: z.array(z.string()).optional(),
  /** Видео URL (YouTube, YouTube Shorts, Instagram Reels) */
  videoUrl: z.string().url().optional(),
  /** Акционное предложение (текстовое описание скидки и т.д.) */
  promotionalOffer: z.string().optional(),
  priceCaption: z.string().optional(),
  promotionDetails: z.string().optional(),
  pricingMode: z.enum(["SINGLE", "MULTIPLE"]).optional(),
  singlePrice: z.number().finite().nonnegative().optional(),
  singlePriceLabel: z.string().optional(),
  pricingOptions: z.array(z.object({
    title: z.string(),
    price: z.number().finite().nonnegative(),
    oldPrice: z.number().optional(),
    description: z.string().optional(),
  })).optional(),
  ctaType: z.enum(["BOOK", "RESERVE", "BUY_TICKET", "SEND_REQUEST", "VISIT_WEBSITE"]).optional(),
  phone: z.string().optional(),
  website: z.string().optional(),
  bookingInstructions: z.string().optional(),
  contactSource: z.enum(["manual", "place"]).optional(),
  contactPhone: z.string().optional(),
  contactPhoneLabel: z.string().nullable().optional(),
  contactPhone2: z.string().nullable().optional(),
  contactPhone2Label: z.string().nullable().optional(),
  contactPhone3: z.string().nullable().optional(),
  contactPhone3Label: z.string().nullable().optional(),
  contactWebsite: z.string().optional(),
  contactSocialLinks: z.array(
    z.object({
      id: z.string().optional(),
      network: z.enum(["instagram", "telegram", "tiktok", "youtube", "other"]),
      url: z.string(),
    }),
  ).optional(),
  faqItems: z.array(z.record(z.string(), z.unknown())).nullish(),
  categoryIds: z.array(z.string()).max(3).optional(),
  interestSlugs: z.array(z.string()).max(5).optional(),
  /** Версия операционных данных, на которой клиент построил форму (`offerOperationalVersion`): защита от записи устаревшего снимка. */
  expectedOperationalVersion: z.string().optional(),
  /** Шаг «Расписание» нового мастера: способ записи, режим работы, закрытые дни. */
  schedule: offerScheduleInputSchema.optional(),
  /** Возраст и формат групп, языки, направления, педагоги. Контент: у опубликованного идёт на модерацию. */
  classContent: classContentInputSchema.optional(),
  status: z.enum(["DRAFT", "PENDING", "PUBLISHED"]).optional(),
  discoverySignalIds: z.array(z.string()).optional(),
  classChipSlugs: z.array(z.string()).optional(),
  /** Шаги мастера, явно завершённые пользователем */
  wizardCompletedSteps: z.array(offerWizardStepKeySchema).optional(),
  productType: offerProductTypeSchema.optional(),
  requestedPlacements: z.array(offerPlacementKeySchema).optional(),
  // Camp/accommodation: null = «тип больше не лагерь, затереть в БД»
  /** Type-specific display details (Offer.details JSONB). Null clears the field. */
  partyPriceMode: z.enum(["EXACT", "FROM", "ON_REQUEST", "FREE", "RANGE", "NONE", "UNKNOWN"]).optional(),
  packageComponents: packageComponentInputSchema.optional(),
  packageComponentsBaseline: packageComponentInputSchema.optional(),
  details: z.record(z.string(), z.unknown()).nullable().optional(),
  // PARTY_SERVICE filterable columns (Phase 3b-2)
  category: partyCategorySchema.nullable().optional(),
  partyLocationType: partyLocationTypeSchema.nullable().optional(),
  minChildren: z.number().int().nullable().optional(),
  maxChildren: z.number().int().nullable().optional(),
  occasions: z.array(partyOccasionSchema).optional(),
  campProgramType: campProgramTypeSchema.nullable(),
  // Camp fields
  campSessions: z.array(campSessionEntrySchema).nullable().optional(),
  campSessionDuration: z.string().nullable().optional(),
  campStayDuration: z.string().nullable().optional(),
  campPlacesCount: z.number().nullable().optional(),
  campGroupSize: z.number().nullable().optional(),
  campDaySchedule: z.string().nullable().optional(),
  campCanSelectDays: z.boolean().optional(),
  campHasExtendedCare: z.boolean().optional(),
  // Accommodation fields
  accommodationProvided: z.boolean().optional(),
  accommodationType: z.string().nullable().optional(),
  accommodationAddress: z.string().nullable().optional(),
  accommodationRooms: z.string().nullable().optional(),
  campIncludedMeals: z.array(campMealKeySchema).nullable().optional(),
  campSafetyInfo: z.string().nullable().optional(),
  campMedicalInfo: z.string().nullable().optional(),
  accommodationConditions: z.string().nullable().optional(),
  mealInfo: z.string().nullable().optional(),
  transferInfo: z.string().nullable().optional(),
  whatToBring: z.string().nullable().optional(),
});

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;

    const offer = await prisma.offer.findUnique({
      where: { id },
      include: {
        place: {
          select: {
            id: true,
            title: true,
            formattedAddr: true,
            customAddress: true,
            ownerBusinessId: true,
            createdByUserId: true,
            city: {
              select: {
                slug: true,
              },
            },
          },
        },
        placements: true,
      },
    });

    if (!offer || !(await canManagePlaceAsync(user, offerAccessTarget(offer)))) {
      return NextResponse.json({ error: "Offer not found" }, { status: 404 });
    }

    return NextResponse.json(offer);

  } catch (error) {
    console.error("Get offer error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// Re-trigger build for schema updates
/** Оффер изменили после загрузки редактора, а владелец сохраняет операционные значения. */
class OfferStaleSnapshotError extends Error {}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const timer = createPublishTimer("publish:offer");
  try {
    const user = await getCurrentUser();
    
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const rawBody = await request.text();
    if (!rawBody.trim()) {
      console.warn("[offer.patch] ignoring empty request body", {
        offerId: id,
        contentLength: request.headers.get("content-length"),
        referer: request.headers.get("referer"),
      });
      return NextResponse.json({ error: "Empty request body" }, { status: 400 });
    }

    let body: unknown;
    try {
      body = JSON.parse(rawBody);
    } catch (error) {
      console.warn("[offer.patch] ignoring invalid json body", {
        offerId: id,
        contentLength: request.headers.get("content-length"),
        referer: request.headers.get("referer"),
        error: error instanceof Error ? error.message : String(error),
      });
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const data = updateOfferSchema.parse(body);
    const interestsCheck =
      data.interestSlugs !== undefined ? checkInterestSlugs(data.interestSlugs) : null;
    if (interestsCheck && !interestsCheck.ok) {
      return NextResponse.json(
        {
          error:
            interestsCheck.reason === "TOO_MANY"
              ? "Можно выбрать не больше 5 интересов"
              : "Выбраны неизвестные интересы",
          code: "INVALID_OFFER_INTERESTS",
        },
        { status: 400 },
      );
    }
    const faqItems = data.faqItems !== undefined ? normalizeFaqItems(data.faqItems) : undefined;
    timer.mark("validate");

    if (data.status === "PUBLISHED" && !canPublishContentDirectly(user.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const existingOffer = await prisma.offer.findUnique({
      where: { id },
      select: {
        id: true,
        title: true,
        kind: true,
        status: true,
        productType: true,
        priceFrom: true,
        priceTo: true,
        priceMode: true,
        priceItems: true,
        priceText: true,
        coverImage: true,
        category: true,
        agePolicy: true,
        ageMinMonths: true,
        ageMaxMonths: true,
        campProgramType: true,
        campSessions: true,
        placeId: true,
        bookingMode: true,
        classFormat: true,
        ownerBusinessId: true,
        place: { select: { ownerBusinessId: true, createdByUserId: true } },
      },
    });

    if (!existingOffer || !(await canManagePlaceAsync(user, offerAccessTarget(existingOffer)))) {
      return NextResponse.json({ error: "Offer not found" }, { status: 404 });
    }

    const updateData: Prisma.OfferUpdateInput = {};

    let targetPlace = existingOffer.place;

    if (data.selectedPlace?.id) {
      const nextPlace = await prisma.place.findUnique({
        where: { id: data.selectedPlace.id },
        select: { id: true, ownerBusinessId: true, createdByUserId: true },
      });

      if (!nextPlace || !(await canManagePlaceAsync(user, nextPlace))) {
        return NextResponse.json(
          { error: "Место не найдено или у вас нет прав на публикацию предложения" },
          { status: 404 },
        );
      }

      targetPlace = nextPlace;

      if (data.selectedPlace.id !== existingOffer.placeId) {
        updateData.place = { connect: { id: data.selectedPlace.id } };
      }
    }

    const resultantStatus = data.status ?? existingOffer.status;
    const targetKind = {
      productType: data.productType ?? existingOffer.productType,
      classFormat: data.classContent ? data.classContent.format : existingOffer.classFormat,
    };
    if (data.selectedPlace === null && existingOffer.placeId) {
      // Убрать место можно только у ещё не опубликованного занятия только онлайн.
      const ownerBusinessId = existingOffer.place?.ownerBusinessId ?? null;
      if (existingOffer.status === "PUBLISHED" || !offerMayOmitPlace(targetKind) || !ownerBusinessId) {
        return NextResponse.json(
          { error: "Без места может быть только занятие онлайн, которое ещё не опубликовано", code: "PLACE_REMOVAL_NOT_ALLOWED" },
          { status: 422 },
        );
      }
      const bookingMode = data.schedule?.bookingMethod ?? existingOffer.bookingMode;
      if (bookingMode === "USE_PUBLICATION_SLOTS" || bookingMode === "USE_PUBLICATION_DATES") {
        return NextResponse.json(
          { error: "Для записи на время выберите место или способ «По заявке»", code: "PLACE_REMOVAL_NOT_ALLOWED" },
          { status: 422 },
        );
      }
      targetPlace = null;
      updateData.place = { disconnect: true };
      updateData.ownerBusiness = { connect: { id: ownerBusinessId } };
    }
    if (offerStatusRequiresPlace(resultantStatus, targetKind) && !targetPlace) {
      return NextResponse.json(
        {
          error: "Место обязательно для отправки на модерацию или публикации",
          code: "PLACE_REQUIRED_FOR_SUBMISSION",
        },
        { status: 422 },
      );
    }

    if (targetPlace && shouldRejectUnlinkedPlaceForOfferMutation({
      role: user.role,
      status: data.status,
      ownerBusinessId: targetPlace.ownerBusinessId,
    })) {
      return NextResponse.json(
        {
          error: "Место не привязано к бизнес-профилю",
          code: "PLACE_NOT_LINKED_TO_BUSINESS",
        },
        { status: 422 },
      );
    }

    // Party offers: strict money on every save (draft included), exact kopecks, no zero main price.
    assertPartyOfferPayloadMoney({
      productType: data.productType ?? existingOffer.productType,
      singlePrice: data.singlePrice,
      partyPriceMode: data.partyPriceMode,
      pricingOptions: data.pricingMode === "MULTIPLE" ? data.pricingOptions : undefined,
    });
    // Party offers: safe media URLs on every save; a cover to submit or publish.
    assertPartyOfferPayloadMedia({
      productType: data.productType ?? existingOffer.productType,
      coverImage: data.coverImage,
      gallery: data.gallery,
      videoUrl: data.videoUrl,
    });

    // Calculate price fields if pricing data is provided
    let priceFrom: number | null = existingOffer.priceFrom;
    let priceTo: number | null = existingOffer.priceTo;
    let priceMode = existingOffer.priceMode;
    let priceItems: Prisma.InputJsonValue | typeof Prisma.DbNull =
      existingOffer.priceItems == null ? Prisma.DbNull : existingOffer.priceItems as Prisma.InputJsonValue;
    let priceText: string | null = existingOffer.priceText;

    const isCampOffer =
      data.campProgramType !== undefined
        ? Boolean(data.campProgramType)
        : Boolean(existingOffer.campProgramType);
    const nextCampSessions =
      data.campSessions !== undefined ? data.campSessions : existingOffer.campSessions;

    if (isCampOffer) {
      const values = getCampSessionPriceValues(nextCampSessions);
      const normalized = normalizePublicationPrice({ priceItems: values.map((price) => ({ price })) });
      priceFrom = normalized.min;
      priceTo = normalized.max;
      priceMode = normalized.mode;
      priceItems = values.map((price) => ({ price })) as Prisma.InputJsonValue;
      priceText = priceFrom != null ? formatPriceFrom(priceFrom) : null;
    } else if (data.pricingMode === "SINGLE" && (data.singlePrice !== undefined || ((data.productType ?? existingOffer.productType) === "PARTY_PACKAGE" && data.partyPriceMode))) {
      const normalized = normalizePublicationPrice({ mode: "EXACT", min: data.singlePrice });
      priceFrom = normalized.min;
      priceTo = normalized.max;
      priceMode = normalized.mode;
      priceItems = Prisma.DbNull;
      priceText = data.singlePriceLabel || null;
    } else if (data.pricingMode === "MULTIPLE" && data.pricingOptions && data.pricingOptions.length > 0) {
      const normalized = normalizePublicationPrice({ priceItems: data.pricingOptions });
      priceFrom = normalized.min;
      priceTo = normalized.max;
      priceMode = normalized.mode;
      priceItems = data.pricingOptions as Prisma.InputJsonValue;
      priceText = formatPriceFrom(priceFrom);
    }
    
    if (data.title !== undefined) updateData.title = data.title;
    if (data.venuePitch !== undefined) updateData.venuePitch = data.venuePitch?.trim() || null;
    if (data.visitorNote !== undefined) updateData.visitorNote = data.visitorNote?.trim() || null;
    // Основное описание (rich text) — в Offer.description; краткое — только если полного нет.
    if (data.description !== undefined && data.description.trim()) {
      updateData.description = data.description;
    } else if (data.shortDescription !== undefined) {
      updateData.description = data.shortDescription;
    }
    if (data.agePolicy !== undefined || data.ageMinMonths !== undefined || data.ageMaxMonths !== undefined) {
      const normalizedAge = normalizeAgePolicy({
        agePolicy: data.agePolicy ?? existingOffer.agePolicy,
        ageMinMonths: data.ageMinMonths !== undefined ? data.ageMinMonths : existingOffer.ageMinMonths,
        ageMaxMonths: data.ageMaxMonths !== undefined ? data.ageMaxMonths : existingOffer.ageMaxMonths,
      });
      updateData.agePolicy = normalizedAge.agePolicy;
      updateData.ageMinMonths = normalizedAge.ageMinMonths;
      updateData.ageMaxMonths = normalizedAge.ageMaxMonths;
    }
    // After the general age: ages of the groups are more specific and win.
    Object.assign(updateData, classContentOfferColumns(data.classContent, data.productType ?? existingOffer.productType));
    if (interestsCheck?.ok) updateData.interestSlugs = interestsCheck.slugs;
    if (data.coverImage !== undefined) updateData.coverImage = data.coverImage;
    if (data.gallery !== undefined) updateData.galleryImages = data.gallery;
    if (data.videoUrl !== undefined) updateData.videoUrl = data.videoUrl;
    if (data.priceCaption !== undefined) updateData.priceCaption = data.priceCaption;
    if (data.promotionDetails !== undefined) updateData.promotionDetails = data.promotionDetails;
    if (data.promotionalOffer !== undefined) updateData.promotionalOffer = data.promotionalOffer;
    if (data.discoverySignalIds !== undefined) updateData.discoverySignalIds = data.discoverySignalIds;
    if (data.classChipSlugs !== undefined) updateData.classChipSlugs = data.classChipSlugs;
    if (data.wizardCompletedSteps !== undefined) updateData.wizardCompletedSteps = data.wizardCompletedSteps;
    if (faqItems !== undefined) updateData.faqItems = faqItems as unknown as Prisma.InputJsonValue;
    if (data.details && "categoryFields" in data.details) {
      const effectiveType = data.productType ?? existingOffer.productType;
      const effectiveCategory = data.category !== undefined ? data.category : existingOffer.category;
      const fields = effectiveType === "PARTY_SERVICE" ? sanitizePartyCategoryFields(effectiveCategory, data.details.categoryFields) : {};
      if (Object.keys(fields).length > 0) data.details.categoryFields = fields; else delete data.details.categoryFields;
    }
    if (data.details !== undefined)
      updateData.details =
        data.details === null ? Prisma.DbNull : (data.details as Prisma.InputJsonValue);
    // PARTY_SERVICE filterable columns
    if (data.category !== undefined) updateData.category = data.category;
    if (data.partyLocationType !== undefined) updateData.partyLocationType = data.partyLocationType;
    if (data.minChildren !== undefined) updateData.minChildren = data.minChildren;
    if (data.maxChildren !== undefined) updateData.maxChildren = data.maxChildren;
    if (data.occasions !== undefined) updateData.occasions = data.occasions;
    if (data.contactSource !== undefined) updateData.contactSource = data.contactSource;
    if (data.contactPhone !== undefined) updateData.contactPhone = data.contactPhone;
    if (data.contactPhoneLabel !== undefined) updateData.contactPhoneLabel = data.contactPhoneLabel;
    if (data.contactPhone2 !== undefined) updateData.contactPhone2 = data.contactPhone2;
    if (data.contactPhone2Label !== undefined) updateData.contactPhone2Label = data.contactPhone2Label;
    if (data.contactPhone3 !== undefined) updateData.contactPhone3 = data.contactPhone3;
    if (data.contactPhone3Label !== undefined) updateData.contactPhone3Label = data.contactPhone3Label;
    if (data.contactWebsite !== undefined) updateData.contactWebsite = data.contactWebsite;
    if (data.contactSocialLinks !== undefined)
      updateData.contactSocialLinks = data.contactSocialLinks as unknown as Prisma.InputJsonValue;
    if (data.campProgramType !== undefined) updateData.campProgramType = data.campProgramType;
    if (data.status !== undefined) {
      updateData.status = data.status;
      if (data.status === "PUBLISHED") {
        updateData.publishedAt = new Date();
      }
    }
    
    // Camp fields
    if (data.campSessions !== undefined)
      updateData.campSessions =
        data.campSessions === null
          ? Prisma.DbNull
          : (data.campSessions as unknown as Prisma.InputJsonValue);
    if (data.campSessionDuration !== undefined) updateData.campSessionDuration = data.campSessionDuration;
    if (data.campStayDuration !== undefined) updateData.campStayDuration = data.campStayDuration;
    if (data.campPlacesCount !== undefined) updateData.campPlacesCount = data.campPlacesCount;
    if (data.campGroupSize !== undefined) updateData.campGroupSize = data.campGroupSize;
    if (data.campDaySchedule !== undefined) updateData.campDaySchedule = data.campDaySchedule;
    if (data.campCanSelectDays !== undefined) updateData.campCanSelectDays = data.campCanSelectDays;
    if (data.campHasExtendedCare !== undefined) updateData.campHasExtendedCare = data.campHasExtendedCare;
    
    // Accommodation fields
    if (data.accommodationProvided !== undefined) updateData.accommodationProvided = data.accommodationProvided;
    if (data.accommodationType !== undefined) updateData.accommodationType = data.accommodationType;
    if (data.accommodationAddress !== undefined) updateData.accommodationAddress = data.accommodationAddress;
    if (data.accommodationRooms !== undefined) updateData.accommodationRooms = data.accommodationRooms;
    if (data.campIncludedMeals !== undefined)
      updateData.campIncludedMeals =
        data.campIncludedMeals === null
          ? Prisma.DbNull
          : (data.campIncludedMeals as unknown as Prisma.InputJsonValue);
    if (data.campSafetyInfo !== undefined) updateData.campSafetyInfo = data.campSafetyInfo;
    if (data.campMedicalInfo !== undefined) updateData.campMedicalInfo = data.campMedicalInfo;
    if (data.accommodationConditions !== undefined) updateData.accommodationConditions = data.accommodationConditions;
    if (data.mealInfo !== undefined) updateData.mealInfo = data.mealInfo;
    if (data.transferInfo !== undefined) updateData.transferInfo = data.transferInfo;
    if (data.whatToBring !== undefined) updateData.whatToBring = data.whatToBring;

    // Не-лагерь: camp-поля из payload не применяем (strip, клиентский гейт
    // обходится); явный campProgramType: null означает смену типа CAMP → другой —
    // тогда зависшие camp-данные в БД затираются
    if (!isCampOffer) {
      const CAMP_UPDATE_KEYS = [
        "campProgramType",
        "campSessions",
        "campSessionDuration",
        "campStayDuration",
        "campPlacesCount",
        "campGroupSize",
        "campDaySchedule",
        "campCanSelectDays",
        "campHasExtendedCare",
        "accommodationProvided",
        "accommodationType",
        "accommodationAddress",
        "accommodationRooms",
        "campIncludedMeals",
        "campSafetyInfo",
        "campMedicalInfo",
        "accommodationConditions",
        "mealInfo",
        "transferInfo",
        "whatToBring",
      ] as const;
      for (const key of CAMP_UPDATE_KEYS) {
        delete updateData[key];
      }

      if (data.campProgramType === null) {
        updateData.campProgramType = null;
        updateData.campSessions = Prisma.DbNull;
        updateData.campSessionDuration = null;
        updateData.campStayDuration = null;
        updateData.campPlacesCount = null;
        updateData.campGroupSize = null;
        updateData.campDaySchedule = null;
        updateData.campCanSelectDays = false;
        updateData.campHasExtendedCare = false;
        updateData.accommodationProvided = false;
        updateData.accommodationType = null;
        updateData.accommodationAddress = null;
        updateData.accommodationRooms = null;
        updateData.campIncludedMeals = Prisma.DbNull;
        updateData.campSafetyInfo = null;
        updateData.campMedicalInfo = null;
        updateData.accommodationConditions = null;
        updateData.mealInfo = null;
        updateData.transferInfo = null;
        updateData.whatToBring = null;
      }
    }

    // Update price fields if they were recalculated
    if ((data.productType ?? existingOffer.productType) === "PARTY_PACKAGE" && data.pricingMode !== "MULTIPLE" &&
        (data.pricingMode === "SINGLE" || !Array.isArray(priceItems)) && data.partyPriceMode && data.partyPriceMode !== "RANGE") {
      const normalized = normalizePublicationPrice({ mode: data.partyPriceMode, min: data.singlePrice });
      priceFrom = normalized.min; priceTo = normalized.max; priceMode = normalized.mode;
    }
    if (data.status === "PENDING" || data.status === "PUBLISHED") {
      assertPartyOfferSubmittablePrice({
        productType: data.productType ?? existingOffer.productType,
        priceMode,
        priceFrom,
        priceItems: priceItems === Prisma.DbNull ? null : priceItems,
      });
      assertPartyOfferSubmittableMedia({
        productType: data.productType ?? existingOffer.productType,
        coverImage: data.coverImage !== undefined ? data.coverImage : existingOffer.coverImage,
      });
      // Venue: every active hall linked to the offer needs its own cover (one count, submit only).
      if (partyOfferRequiresHallCovers({
        productType: data.productType ?? existingOffer.productType,
        category: data.category !== undefined ? data.category : existingOffer.category,
      })) {
        const hallsWithoutCover = await prisma.bookingUnit.count({
          where: { status: "ACTIVE", coverImage: null, offers: { some: { offerId: id } } },
        });
        if (hallsWithoutCover > 0) throw new PartyOfferMediaError(HALL_COVER_REQUIRED_ERROR);
      }
    }
    if (priceFrom !== existingOffer.priceFrom) updateData.priceFrom = priceFrom;
    if (priceTo !== existingOffer.priceTo) updateData.priceTo = priceTo;
    if (priceMode !== existingOffer.priceMode) updateData.priceMode = priceMode;
    if (data.pricingMode !== undefined || isCampOffer) updateData.priceItems = priceItems;
    updateData.currency = "BYN";
    if (priceText !== existingOffer.priceText) updateData.priceText = priceText;
    const productType =
      data.productType !== undefined
        ? data.productType
        : existingOffer.productType ??
          inferOfferProductType({
            campProgramType:
              data.campProgramType !== undefined
                ? data.campProgramType
                : existingOffer.campProgramType,
            kind: existingOffer.kind,
          });
    const shouldPersistProductType =
      data.productType !== undefined || existingOffer.productType == null;

    if (shouldPersistProductType) {
      updateData.productType = productType;
      updateData.kind = mapProductTypeToLegacyKind(productType);
    }

    // Тип сменился с party (PARTY_SERVICE/PARTY_PACKAGE) на другой — зависшие
    // party-колонки и party-ветка details затираются (аналог CAMP-wipe выше).
    const wasPartyOffer =
      existingOffer.productType === "PARTY_SERVICE" ||
      existingOffer.productType === "PARTY_PACKAGE";
    const isPartyOffer =
      productType === "PARTY_SERVICE" || productType === "PARTY_PACKAGE";
    if (wasPartyOffer && !isPartyOffer) {
      updateData.category = null;
      updateData.partyLocationType = null;
      updateData.minChildren = null;
      updateData.maxChildren = null;
      updateData.occasions = [];
      if (data.details === undefined) {
        updateData.details = Prisma.DbNull;
      }
    }

    // Расписание: колонки записи идут через общую проверку по полям и журнал операционных правок.
    assertScheduleValid(data.schedule);
    Object.assign(updateData, scheduleOfferColumns(data.schedule));

    // Результат проверки опубликованного оффера по полям (заполняется внутри транзакции).
    const gate: {
      skipRequestedPlacements: boolean;
      moderationNotice: { message: string; fields: string[]; code: string } | null;
      journal: { columns: string[]; before: Record<string, unknown>; after: Record<string, unknown> } | null;
      /** Для опубликованного оффера проекция смен строится из итоговых данных, а не из payload. */
      campProjection: { isCamp: boolean; sessions: unknown } | null;
      skipCategories: boolean;
      scheduleTypeChangePending: boolean;
      /** Создана новая ожидающая ревизия (а не обновлена существующая) — уведомляем админов. */
      revisionCreated: boolean;
      revisionId: string | null;
    } = {
      skipRequestedPlacements: false,
      moderationNotice: null,
      journal: null,
      campProjection: null,
      skipCategories: false,
      scheduleTypeChangePending: false,
      revisionCreated: false,
      revisionId: null,
    };

    const gateApplies = !canPublishContentDirectly(user.role);

    const offer = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Offer" WHERE "id" = ${id} FOR UPDATE`;
      const packageLive = await tx.offer.findUniqueOrThrow({ where: { id } });
      const readPackageRows = data.packageComponents !== undefined ||
        (packageLive.productType === "PARTY_PACKAGE" && (updateData.priceMode !== undefined || updateData.priceFrom !== undefined));
      const packageRows = readPackageRows ? await tx.packageComponent.findMany({
        where: { packageId: id, archivedAt: null }, orderBy: [{ position: "asc" }, { id: "asc" }],
      }) : [];
      const packageBaseline = componentRows(packageRows);
      const changesLivePrice = updateData.priceMode !== undefined || updateData.priceFrom !== undefined;
      if (changesLivePrice && (packageLive.status === "PUBLISHED" || data.packageComponents === undefined)) {
        validatePackageCredits(packageBaseline, String(updateData.priceMode ?? packageLive.priceMode),
          typeof updateData.priceFrom === "number" ? updateData.priceFrom : packageLive.priceFrom);
      }
      if (data.packageComponents !== undefined) {
        if ((data.productType ?? packageLive.productType) !== "PARTY_PACKAGE" ||
            data.packageComponents.some(row => row.id && !packageBaseline.some(saved => saved.id === row.id))) {
          throw new PackageComponentsError("Компонент не принадлежит этому пакету");
        }
        if (JSON.stringify(data.packageComponentsBaseline) !== JSON.stringify(packageBaseline)) {
          throw new PackageComponentsError("Состав изменился. Откройте предложение заново");
        }
        validatePackageCredits(data.packageComponents, String(updateData.priceMode ?? packageLive.priceMode),
          typeof updateData.priceFrom === "number" ? updateData.priceFrom : packageLive.priceFrom);
      }
      if (data.packageComponents !== undefined) {
        const details = data.details ?? packageLive.details;
        if (details && typeof details === "object" && !Array.isArray(details)) {
          const nextDetails = { ...details } as Record<string, unknown>;
          delete nextDetails.includedCategories;
          updateData.details = nextDetails as Prisma.InputJsonValue;
        }
      }
      const packageChanged = data.packageComponents !== undefined &&
        JSON.stringify(data.packageComponents) !== JSON.stringify(packageBaseline);

      if (gateApplies) {
        // Сравнение с живой строкой и запись — один снимок: блокируем строку, чтобы правка админа
        // между чтением и записью не была перезаписана устаревшим контентом из payload мастера.
        const live = packageLive;
        const liveRecord = live as unknown as Record<string, unknown>;
        const updateRecord = updateData as Record<string, unknown>;

        // «Отправка на модерацию» из мастера добавляет к payload синтетический `status: PENDING`.
        // Для опубликованного оффера не-админа это не правка автора: опубликованное не снимаем с
        // публикации и не показываем ложное «контент отклонён».
        if (live.status === "PUBLISHED" && updateRecord.status === "PENDING") {
          delete updateRecord.status;
        }

        // Колонки, присутствовавшие в запросе (до отбрасывания), и исходные смены: нужны для пересчёта ревизии.
        const presentColumns = Object.keys(updateRecord).filter(
          (column) => column !== "status" && column !== "place",
        );
        const proposedCampSessions = updateRecord.campSessions;
        if ("campSessions" in updateRecord) presentColumns.push("campSessionTexts");
        if (data.requestedPlacements !== undefined) presentColumns.push("requestedPlacements");
        if (data.categoryIds !== undefined) presentColumns.push("categoryIds");
        if (data.selectedPlace?.id) presentColumns.push("placeId");

        if (data.packageComponents !== undefined) presentColumns.push("packageComponents");
        let campTextsChanged = false;
        if (live.status === "PUBLISHED" && "campSessions" in updateRecord) {
          const campResult = mergeCampSessionsForPublished(live.campSessions, updateRecord.campSessions);
          updateRecord.campSessions = campResult.merged as unknown as Prisma.InputJsonValue;
          campTextsChanged = campResult.contentChanged;
        }

        // Сравниваем с живыми значениями в том виде, в каком их получает форма (нормализация rich text,
        // синтез из старых полей), иначе неизменённый снимок выглядит как правка контента.
        const changedColumns = collectChangedOfferColumns(updateRecord, {
          ...liveRecord,
          ...liveOfferComparableOverlay(live),
        });

        // `priceText`: «от N BYN», выведенное из чисел, — операционная правка; произвольная подпись
        // (из `priceCaption`) — контент. Переименовываем только первый случай.
        const priceTextIndex = changedColumns.indexOf("priceText");
        if (priceTextIndex >= 0) {
          const toNumber = (value: unknown): number | null =>
            value === null || value === undefined ? null : Number(String(value));
          const effectivePriceFrom = toNumber("priceFrom" in updateRecord ? updateRecord.priceFrom : live.priceFrom);
          const derivedPriceText = effectivePriceFrom != null ? formatPriceFrom(effectivePriceFrom) : null;
          if (offerValuesEqual(updateRecord.priceText, derivedPriceText)) {
            changedColumns[priceTextIndex] = "priceTextDerived";
          }
        }

        if (campTextsChanged) changedColumns.push("campSessionTexts");
        if (live.status === "PUBLISHED" && data.requestedPlacements !== undefined) {
          const currentPlacements = await tx.offerPlacement.findMany({
            where: { offerId: id },
            select: { key: true },
          });
          const current = currentPlacements.map((placement) => placement.key).sort();
          const next = [...new Set(data.requestedPlacements)].sort();
          if (!offerValuesEqual(current, next)) changedColumns.push("requestedPlacements");
        }

        if (live.status === "PUBLISHED" && data.categoryIds !== undefined) {
          const currentCategories = await tx.offerCategory.findMany({
            where: { offerId: id },
            select: { categoryId: true },
          });
          const current = currentCategories.map((row) => row.categoryId).sort();
          const next = [...new Set(data.categoryIds)].sort();
          if (!offerValuesEqual(current, next)) changedColumns.push("categoryIds");
        }

        // Номера телефонов — операционные, только пока это действительно номер: произвольный текст
        // в поле «телефон» показывается публично, поэтому такое значение уходит в контент.
        const invalidPhoneColumns = ["contactPhone", "contactPhone2", "contactPhone3"].filter((column) => {
          if (!changedColumns.includes(column)) return false;
          const value = updateRecord[column];
          return typeof value === "string" && value.trim() !== "" && !isValidOfferPhone(value);
        });

        // Смена типа предложения (в т.ч. на/с лагеря) — контент. Всё, что из неё выведено (цена из смен,
        // смены, тип/вид), уходит вместе с ней: иначе живая карточка получит цену и смены нового типа
        // при прежнем типе.
        const TYPE_SWITCH_COLUMNS = ["productType", "kind", "campProgramType"];
        const TYPE_DERIVED_COLUMNS = [
          "priceFrom",
          "priceTo",
          "priceMode",
          "priceItems",
          "priceText",
          "priceTextDerived",
          "campSessions",
        ];
        if (packageChanged) changedColumns.push("packageComponents");
        const typeSwitched = TYPE_SWITCH_COLUMNS.some((column) => changedColumns.includes(column));
        const typeDerivedColumns = typeSwitched
          ? TYPE_DERIVED_COLUMNS.filter((column) => changedColumns.includes(column))
          : [];

        const decision = decidePublishedOfferEdit({
          role: user.role,
          currentStatus: live.status,
          changedColumns,
          forceContentColumns: [...invalidPhoneColumns, ...typeDerivedColumns],
        });

        gate.scheduleTypeChangePending = live.status === "PUBLISHED" &&
          TYPE_SWITCH_COLUMNS.some(column => decision.contentColumns.includes(column));

        // Устаревший снимок формы: цены/смены/телефоны изменили после загрузки редактора (например, админ
        // поправил цену), а владелец сохраняет операционные значения. Мы не знаем, какие из них он правил
        // сам, поэтому не перезаписываем чужие правки — просим обновить страницу. Версия — хэш значений,
        // а не `updatedAt` (фоновые задачи двигают его без правок данных). Контент конфликта не создаёт
        // (он уходит в ревизию).
        if (
          live.status === "PUBLISHED" &&
          decision.operationalColumns.length > 0 &&
          data.expectedOperationalVersion &&
          data.expectedOperationalVersion !== offerOperationalVersion(liveRecord)
        ) {
          throw new OfferStaleSnapshotError();
        }

        if (live.status === "PUBLISHED") {
          // Контентные правки не пишем в живую строку, а кладём в ожидающую ревизию (ушедшую на модерацию).
          // Операционные (цены, расписание, контакты) уже в updateData и применяются сразу.
          let visibleContent = decision.contentColumns.filter((column) => column !== "status");
          // Смена места в updateData — Prisma-синтаксис (`place.connect`); в ревизии хранится `placeId`.
          visibleContent = visibleContent.map((column) => (column === "place" ? "placeId" : column));
          // Смена типа на/с лагеря: смены уходят в ревизию целиком (`campSessions`), отдельные тексты не нужны.
          if (visibleContent.includes("campSessions")) {
            visibleContent = visibleContent.filter((column) => column !== "campSessionTexts");
          }

          const proposalValues: Record<string, unknown> = {};
          for (const column of visibleContent) {
            if (column === "packageComponents") proposalValues[column] = { rows: data.packageComponents, baseline: packageBaseline };
            else if (column === "requestedPlacements") proposalValues[column] = data.requestedPlacements;
            else if (column === "categoryIds") proposalValues[column] = data.categoryIds;
            else if (column === "placeId") proposalValues[column] = data.selectedPlace?.id;
            else if (column === "campSessionTexts" || column === "campSessions") proposalValues[column] = proposedCampSessions;
            else proposalValues[column] = updateRecord[column];
          }

          for (const column of decision.contentColumns) {
            if (column === "requestedPlacements") gate.skipRequestedPlacements = true;
            else if (column === "categoryIds") gate.skipCategories = true;
            else delete updateRecord[column];
          }

          const saved = await savePendingOfferRevision(tx, {
            offerId: id,
            authorId: user.id,
            proposal: buildRevisionProposal(visibleContent, proposalValues),
            presentColumns,
            live: { ...liveRecord, ...liveOfferComparableOverlay(live) } as Record<string, unknown> & { updatedAt?: Date },
          });
          gate.revisionCreated = saved.created;
          gate.revisionId = saved.revisionId;

          if (visibleContent.length > 0) {
            gate.moderationNotice = {
              message: buildModerationNoticeMessage({
                contentColumns: visibleContent,
                operationalColumns: decision.operationalColumns,
              }),
              fields: visibleContent,
              code: OFFER_PUBLISHED_REQUIRES_MODERATION_CODE,
            };
          }
        }

        if (live.status === "PUBLISHED") {
          // Тип «лагерь» у опубликованного оффера не меняется (смена типа — контент). Проекция смен строится
          // из принятых данных — после отбрасывания контентных колонок: если `campSessions` ушла вместе со
          // сменой типа, проекция берёт живые смены, а не присланные.
          gate.campProjection = {
            isCamp: Boolean(live.campProgramType),
            sessions: "campSessions" in updateRecord ? updateRecord.campSessions : live.campSessions,
          };
        }

        if (decision.operationalColumns.length > 0) {
          const actualColumn = (column: string) => (column === "priceTextDerived" ? "priceText" : column);
          const toJournal = (value: unknown) =>
            value !== null && typeof value === "object" && value.constructor?.name === "DbNull"
              ? null
              : JSON.parse(JSON.stringify(value ?? null));
          gate.journal = {
            columns: decision.operationalColumns,
            before: Object.fromEntries(
              decision.operationalColumns.map((column) => [actualColumn(column), toJournal(liveRecord[actualColumn(column)])]),
            ),
            after: Object.fromEntries(
              decision.operationalColumns.map((column) => [actualColumn(column), toJournal(updateRecord[actualColumn(column)])]),
            ),
          };
        }
      }

      const scheduleBefore =
        data.schedule && gateApplies && existingOffer.status === "PUBLISHED"
          ? await snapshotOfferSchedule(tx, id)
          : null;

      const publicationPlaceId = updateData.place?.connect?.id ?? packageLive.placeId;
      if ((updateData.status ?? packageLive.status) === "PUBLISHED" && !packageLive.archivedAt &&
          (packageLive.status !== "PUBLISHED" || publicationPlaceId !== packageLive.placeId)) {
        await assertOfferPublicationQuota(tx, { placeId: publicationPlaceId, ownerBusinessId: packageLive.ownerBusinessId }, id);
      }
      await tx.offer.update({
        where: { id },
        data: updateData,
      });

      if (data.packageComponents !== undefined && !(gateApplies && packageLive.status === "PUBLISHED")) {
        await savePackageComponents(tx, id, data.packageComponents, packageBaseline, true);
      }
      await applyOfferSchedule({
        db: tx,
        offerId: id,
        input: data.schedule,
        externalUrlNeedsModeration: gateApplies && existingOffer.status === "PUBLISHED",
        typeChangeRequiresModeration: gate.scheduleTypeChangePending,
      });

      if (scheduleBefore) {
        await tx.adminAuditLog.create({
          data: {
            actorId: user.id,
            actorRole: user.role,
            action: "offer.schedule_edit",
            entityType: "Offer",
            entityId: id,
            before: scheduleBefore,
            after: await snapshotOfferSchedule(tx, id),
            metadata: { status: existingOffer.status },
          },
        });
      }

      if (gate.journal) {
        await tx.adminAuditLog.create({
          data: {
            actorId: user.id,
            actorRole: user.role,
            action: "offer.operational_edit",
            entityType: "Offer",
            entityId: id,
            before: gate.journal.before as Prisma.InputJsonValue,
            after: gate.journal.after as Prisma.InputJsonValue,
            metadata: { columns: gate.journal.columns, status: existingOffer.status },
          },
        });
      }

      await syncOfferPersistenceLayer({
        db: tx,
        offerId: id,
        actorUserId: user.id,
        productType,
        requestedPlacementsStrategy: "preserve_if_missing",
        requestedPlacements: gate.skipRequestedPlacements ? undefined : data.requestedPlacements,
        requestedPlacementsProvided: !gate.skipRequestedPlacements && data.requestedPlacements !== undefined,
      });
      if (!gateApplies) {
        // Staff publication is the moderation decision (LX-01).
        await approveRequestedBirthdayPlacementInTx(tx, id, { id: user.id, role: user.role }, "offer.direct_publish");
      }

      if (data.categoryIds !== undefined) {
        if (!gate.skipCategories) {
          await syncOfferCategories({ db: tx, offerId: id, productType, categoryIds: data.categoryIds });
        }
      }

      // Only CAMP edits own this projection. Other schedule kinds also use
      // OfferSession, so a regular offer edit must not erase their sessions.
      const campProjection = gate.campProjection ?? { isCamp: isCampOffer, sessions: nextCampSessions };
      if (campProjection.isCamp || existingOffer.productType === "CAMP") {
        await projectCampSessions(
          tx,
          id,
          (campProjection.isCamp ? campProjection.sessions : []) as Parameters<typeof projectCampSessions>[2],
        );
      }

      return tx.offer.findUniqueOrThrow({
        where: { id },
        select: {
          id: true,
          title: true,
          status: true,
          slug: true,
          publishedAt: true,
          updatedAt: true,
          components: { where: { archivedAt: null }, orderBy: [{ position: "asc" }, { id: "asc" }] },
          productType: true,
          placements: true,
          place: {
            select: {
              id: true,
              title: true,
              formattedAddr: true,
              customAddress: true,
              city: {
                select: {
                  slug: true,
                },
              },
            },
          },
        },
      });
    });
    timer.mark("status");

    if (offer.status === "PUBLISHED") {
      runAfterPublishResponse("publish:offer", "ensure published offer slug", () =>
        ensurePublishedOfferHasSlug(offer.id),
      );
    } else if (
      data.title !== undefined &&
      typeof data.title === "string" &&
      data.title.trim()
    ) {
      const title = data.title.trim();
      runAfterPublishResponse("publish:offer", "assign draft offer slug", () =>
        assignOfferSlugIfMissing(offer.id, title),
      );
    }

    // Notify only on an actual transition into moderation. Re-saving an
    // already-PENDING offer must not create duplicate alerts.
    if (
      !canPublishContentDirectly(user.role) &&
      offer.status === "PENDING" &&
      existingOffer.status !== "PENDING"
    ) {
      try {
        await notifyAdminsPublicationSubmitted({
          publicationType: "OFFER",
          publicationId: offer.id,
          publicationTitle: offer.title,
        });
      } catch (error) {
        console.error("[offer-update] admin moderation notification failed:", error);
      }
    }
    // Новая ревизия опубликованного оффера (не обновление существующей) — зовём админов на модерацию.
    if (gate.revisionCreated) {
      try {
        await notifyAdminsPublicationSubmitted({
          publicationType: "OFFER",
          publicationId: offer.id,
          publicationTitle: `${offer.title} — правки опубликованного`,
          actionUrl: gate.revisionId ? `/admin/content/offers/revisions/${gate.revisionId}` : undefined,
        });
      } catch (error) {
        console.error("[offer-update] admin revision notification failed:", error);
      }
    }
    timer.mark("notifications");

    // Sync media usage if cover or gallery changed (don't block on errors)
    const mediaChanged = data.coverImage !== undefined || data.gallery !== undefined || data.classContent?.teachers !== undefined;
    if (mediaChanged) {
      try {
        await syncOfferMediaUsage(offer.id);
      } catch (error) {
        console.error(`Failed to sync media usage for offer ${offer.id}:`, error);
      }
    }

    // Refresh only placements that an admin explicitly created. This function
    // never auto-enrolls Offer sessions into Stories.
    await syncOfferHomeStoryPlacements(offer.id);

    timer.mark("response");
    timer.log({ status: offer.status });

    // Свежая версия операционных данных — форма отправляет её со следующим сохранением.
    const freshRow = await prisma.offer.findUnique({ where: { id } });
    const operationalVersion = freshRow ? offerOperationalVersion(freshRow as unknown as Record<string, unknown>) : undefined;

    return NextResponse.json({
      ...offer,
      operationalVersion,
      ...(data.packageComponents !== undefined ? {
        packageComponentsState: {
          rows: gateApplies && existingOffer.status === "PUBLISHED" ? data.packageComponents : componentRows(offer.components),
          baseline: componentRows(offer.components),
        },
      } : {}),
      ...(gate.moderationNotice ? { moderationNotice: gate.moderationNotice } : {}),
    });

  } catch (error) {
    timer.log({ error: 1 });
    console.error("Update offer error:", error);

    if (error instanceof OfferPublicationQuotaError) return NextResponse.json({ error: error.message, code: error.code }, { status: 409 });
    if (error instanceof PackageComponentsError) return NextResponse.json({ error: error.message }, { status: 409 });
    if (error instanceof PartyOfferMoneyError || error instanceof PartyOfferMediaError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: 422 });
    }

    if (error instanceof OfferCategoriesError) {
      return NextResponse.json(
        {
          error:
            error.code === "TOO_MANY"
              ? "Можно выбрать не больше 3 категорий"
              : "Выбраны категории, которые не подходят для этого формата",
          code: "INVALID_OFFER_CATEGORIES",
        },
        { status: 400 },
      );
    }

    if (error instanceof OfferScheduleValidationError) {
      return NextResponse.json({ error: error.message, code: "INVALID_OFFER_SCHEDULE" }, { status: 400 });
    }

    if (error instanceof OfferExternalUrlRequiresModerationError) {
      return NextResponse.json(
        {
          error: "OFFER_EXTERNAL_URL_REQUIRES_MODERATION",
          code: "OFFER_EXTERNAL_URL_REQUIRES_MODERATION",
          message: "Ссылку внешней записи опубликованного предложения нельзя изменить напрямую",
          description: "Внешние ссылки проходят модерацию. Обратитесь в поддержку или выберите другой способ записи.",
        },
        { status: 403 },
      );
    }

    if (error instanceof OfferStaleSnapshotError) {
      return NextResponse.json(
        {
          error: "OFFER_STALE_SNAPSHOT",
          code: "OFFER_STALE_SNAPSHOT",
          message: "Предложение изменили, пока вы его редактировали",
          description: "Обновите страницу, чтобы не затереть чужие правки цен, расписания и контактов, и повторите изменения.",
        },
        { status: 409 },
      );
    }
    
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        formatZodErrorResponse(error),
        { status: 400 }
      );
    }

    return NextResponse.json(
      {
        error: "Internal server error",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;

    const offer = await prisma.offer.findUnique({
      where: { id },
      include: {
        place: { select: { ownerBusinessId: true, createdByUserId: true } },
      },
    });

    if (!offer || !(await canManagePlaceAsync(user, offerAccessTarget(offer)))) {
      return NextResponse.json(
        { error: "Offer not found or cannot be deleted" },
        { status: 404 }
      );
    }

    const deleteOperation = offer.archivedAt ? "deleteArchived" : "deleteDraft";

    if (deleteOperation === "deleteArchived" && user.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Удаление из архива доступно только администратору" },
        { status: 403 },
      );
    }

    await assertContentLifecycleOperationAllowed({
      contentType: "OFFER",
      contentId: id,
      operation: deleteOperation,
      status: offer.status,
      archivedAt: offer.archivedAt,
      actorRole: user.role,
      prisma,
    });

    await prisma.offer.delete({
      where: { id },
    });
    await syncOfferHomeStoryPlacements(id);

    return NextResponse.json({ success: true });

  } catch (error) {
    if (isContentLifecycleOperationError(error)) {
      return NextResponse.json(
        lifecycleErrorResponsePayload(error),
        { status: error.statusCode },
      );
    }
    console.error("Delete offer error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
