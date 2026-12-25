import { assertOfferPublicationQuota, OfferPublicationQuotaError } from "@/server/offers/offerPublicationQuota";
import { packageComponentInputSchema, PackageComponentsError, savePackageComponents } from "@/server/offers/packageComponents";
import { sanitizePartyCategoryFields } from "@/lib/offers/partyCategoryDetails";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/server";
import prisma from "@/lib/prisma";
import { z } from "zod";
import { AgePolicy, Prisma } from "@prisma/client";
import { normalizeAgePolicy } from "@/lib/age/agePolicy";
import { canPublishContentDirectly } from "@/lib/auth/businessContentAccess";
import { canBusinessCreateOffer } from "@/lib/business/publicationAvailability";
import { canManagePlaceAsync, getUserBusinessId } from "@/lib/auth/placeAccess";
import { checkUserBusinessPermission } from "@/server/permissions/business-permissions";
import { assignOfferSlugIfMissing } from "@/lib/slug/offerSlugService";
import { formatPriceFrom } from "@/lib/formatters/format-price";
import { getCampSessionPriceValues } from "@/lib/offers/campPricing";
import { normalizePublicationPrice } from "@/domain/pricing/normalizedPrice";
import { ensurePublishedOfferHasSlug } from "@/lib/slug/publishSlugGuards";
import { createPublishTimer, runAfterPublishResponse } from "@/server/utils/publishPipeline";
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
import { syncOfferPersistenceLayer } from "@/server/offers/offerPersistence";
import { approveRequestedBirthdayPlacementInTx } from "@/server/offers/birthdayPlacementModeration";
import { checkInterestSlugs } from "@/lib/offers/offerInterests";
import { classContentInputSchema, classContentOfferColumns } from "@/lib/offers/offerClassContent";
import { OfferCategoriesError, syncOfferCategories } from "@/server/offers/offerCategories";
import { projectCampSessions } from "@/server/offers/campSessionProjection";
import { syncOfferMediaUsage } from "@/server/services/media/media-usage.service";
import { normalizeFaqItems } from "@/lib/faq/faqItems";
import { formatZodErrorResponse } from "@/lib/validation/zodErrorResponse";
import { PartyOfferMoneyError, assertPartyOfferPayloadMoney, assertPartyOfferSubmittablePrice } from "@/lib/offers/partyOfferMoney";
import { PartyOfferMediaError, assertPartyOfferPayloadMedia, assertPartyOfferSubmittableMedia } from "@/lib/offers/partyOfferMedia";
import { offerMayOmitPlace } from "@/lib/offers/offerPlaceRequirement";
import { shouldRejectUnlinkedPlaceForOfferMutation } from "@/lib/offers/offerLinkedBusinessAccess";
import { notifyAdminsPublicationSubmitted } from "@/server/services/notification.service";
import { offerScheduleInputSchema } from "@/lib/offers/offerSchedule";
import {
  OfferScheduleValidationError,
  applyOfferSchedule,
  assertScheduleValid,
  scheduleOfferColumns,
} from "@/server/offers/offerSchedule.service";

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

const createOfferSchema = z.object({
  source: z.enum(["PLACE", "EVENT"]),
  /** Идемпотентность create (повтор после таймаута / double-click) */
  createRequestId: z.string().max(64).optional(),
  selectedPlace: z.object({
    id: z.string(),
  }).optional(),
  selectedEvent: z.object({
    id: z.string(),
  }).optional(),
  kind: z.enum(["VISIT", "CLASS", "PARTY", "EVENT_TICKET"]),
  title: z.string().min(1),
  shortDescription: z.string().min(1),
  description: z.string().optional(),
  venuePitch: z.string().max(140).nullable().optional(),
  visitorNote: z.string().max(160).nullable().optional(),
  agePolicy: z.nativeEnum(AgePolicy),
  ageMinMonths: z.number().nullable().optional(),
  ageMaxMonths: z.number().nullable().optional(),
  coverImage: z.string().optional(),
  /** Публичные URL изображений галереи (как возвращает /api/upload). */
  gallery: z.array(z.string()).optional(),
  /** Видео URL (YouTube, YouTube Shorts, Instagram Reels) */
  videoUrl: z.string().url().optional(),
  /** Акционное предложение (текстовое описание скидки и т.д.) */
  promotionalOffer: z.string().optional(),
  priceCaption: z.string().optional(),
  promotionDetails: z.string().optional(),
  pricingMode: z.enum(["SINGLE", "MULTIPLE"]),
  singlePrice: z.number().finite().nonnegative().optional(),
  singlePriceLabel: z.string().optional(),
  pricingOptions: z.array(z.object({
    title: z.string(),
    price: z.number().finite().nonnegative(),
    oldPrice: z.number().optional(),
    description: z.string().optional(),
  })).default([]),
  ctaType: z.enum(["BOOK", "RESERVE", "BUY_TICKET", "SEND_REQUEST", "VISIT_WEBSITE"]),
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
  /** Категории предложения (до 3, справочник зависит от формата). */
  categoryIds: z.array(z.string()).max(3).optional(),
  /** Интересы ребёнка (до 5), slug из SYSTEM_INTERESTS. */
  interestSlugs: z.array(z.string()).max(5).optional(),
  status: z.enum(["DRAFT", "PENDING", "PUBLISHED"]).default("DRAFT"),
  discoverySignalIds: z.array(z.string()).default([]),
  classChipSlugs: z.array(z.string()).default([]),
  /** Шаги мастера, явно завершённые пользователем */
  wizardCompletedSteps: z.array(offerWizardStepKeySchema).optional(),
  productType: offerProductTypeSchema.optional(),
  requestedPlacements: z.array(offerPlacementKeySchema).optional(),
  /** Type-specific display details (Offer.details JSONB). Validated per productType client-side. */
  partyPriceMode: z.enum(["EXACT", "FROM", "ON_REQUEST", "FREE", "RANGE", "NONE", "UNKNOWN"]).optional(),
  packageComponents: packageComponentInputSchema.optional(),
  packageComponentsBaseline: packageComponentInputSchema.optional(),
  details: z.record(z.string(), z.unknown()).optional(),
  /** Шаг «Расписание» нового мастера: способ записи, режим работы, закрытые дни. */
  schedule: offerScheduleInputSchema.optional(),
  /** Возраст и формат групп, языки, направления, педагоги. Контент: у опубликованного идёт на модерацию. */
  classContent: classContentInputSchema.optional(),
  // PARTY_SERVICE filterable columns (Phase 3b-2)
  category: partyCategorySchema.nullable().optional(),
  partyLocationType: partyLocationTypeSchema.nullable().optional(),
  minChildren: z.number().int().nullable().optional(),
  maxChildren: z.number().int().nullable().optional(),
  occasions: z.array(partyOccasionSchema).optional(),
  campProgramType: campProgramTypeSchema,
  // Camp fields
  campSessions: z.array(campSessionEntrySchema).optional(),
  campSessionDuration: z.string().optional(),
  campStayDuration: z.string().optional(),
  campPlacesCount: z.number().optional(),
  campGroupSize: z.number().optional(),
  campDaySchedule: z.string().optional(),
  campCanSelectDays: z.boolean().optional(),
  campHasExtendedCare: z.boolean().optional(),
  // Accommodation fields
  accommodationProvided: z.boolean().optional(),
  accommodationType: z.string().optional(),
  accommodationAddress: z.string().optional(),
  accommodationRooms: z.string().optional(),
  campIncludedMeals: z.array(campMealKeySchema).optional(),
  campSafetyInfo: z.string().optional(),
  campMedicalInfo: z.string().optional(),
  accommodationConditions: z.string().optional(),
  mealInfo: z.string().optional(),
  transferInfo: z.string().optional(),
  whatToBring: z.string().optional(),
});

function isPlatformContentStaff(role: string): boolean {
  return role === "ADMIN" || role === "MODERATOR";
}

// Re-trigger build for schema updates
export async function POST(request: NextRequest) {
  const timer = createPublishTimer("publish:offer");
  try {
    const user = await getCurrentUser();
    
    if (!user) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }
    if (!canBusinessCreateOffer(user.role)) {
      return NextResponse.json(
        { error: "Создание предложений для бизнеса временно недоступно", code: "BUSINESS_OFFER_CREATION_PAUSED" },
        { status: 403 },
      );
    }

    const body = await request.json();
    const data = createOfferSchema.parse(body);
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
    const faqItems = normalizeFaqItems(data.faqItems);
    timer.mark("validate");

    if (data.status === "PUBLISHED" && !canPublishContentDirectly(user.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Идемпотентность: повтор запроса с тем же createRequestId возвращает уже созданный оффер
    const idempotencyKey = data.createRequestId
      ? `${user.id}:${data.createRequestId}`
      : null;
    if (idempotencyKey) {
      const existing = await prisma.offer.findUnique({
        where: { createRequestId: idempotencyKey },
        select: { id: true, title: true, status: true, slug: true, publishedAt: true },
      });
      if (existing) {
        timer.mark("response");
        timer.log({ status: existing.status, idempotent: 1 });
        return NextResponse.json(existing);
      }
    }

    // Verify place access (business member/owner or platform staff)
    const placeless = !data.selectedPlace
      && offerMayOmitPlace({ productType: data.productType, classFormat: data.classContent?.format });
    if (data.source === "PLACE" && (data.selectedPlace || placeless)) {
      const placelessOwnerId = placeless ? await getUserBusinessId(user.id) : null;
      if (placeless && !placelessOwnerId) {
        return NextResponse.json(
          { error: "Занятие без места можно создать только от имени бизнеса. Выберите место", code: "ONLINE_OWNER_REQUIRED" },
          { status: 422 },
        );
      }
      // Без места права проверяются по бизнесу, который станет владельцем занятия.
      const place = data.selectedPlace
        ? await prisma.place.findUnique({
            where: { id: data.selectedPlace.id },
            select: { id: true, ownerBusinessId: true, createdByUserId: true },
          })
        : { id: null, ownerBusinessId: placelessOwnerId, createdByUserId: "" };

      if (!place) {
        return NextResponse.json(
          { error: "Место не найдено" },
          { status: 404 },
        );
      }

      if (!(await canManagePlaceAsync(user, place))) {
        return NextResponse.json(
          { error: "Место не найдено" },
          { status: 404 },
        );
      }

      // PENDING/PUBLISHED business mutations require a linked, verified business
      // and explicit publish permission. DRAFT may remain editable before verification.
      if (!isPlatformContentStaff(user.role) && data.status !== "DRAFT") {
        if (!place.ownerBusinessId) {
          return NextResponse.json(
            {
              error: "Место не привязано к бизнес-профилю",
              code: "PLACE_NOT_LINKED_TO_BUSINESS",
            },
            { status: 422 },
          );
        }

        const canPublish = await checkUserBusinessPermission(
          user,
          place.ownerBusinessId,
          "content.publish",
        );
        if (!canPublish) {
          return NextResponse.json(
            { error: "Forbidden", code: "BUSINESS_CONTENT_PUBLISH_FORBIDDEN" },
            { status: 403 },
          );
        }

        const business = await prisma.business.findUnique({
          where: { id: place.ownerBusinessId },
          select: { verificationStatus: true },
        });
        if (!business || business.verificationStatus !== "APPROVED") {
          return NextResponse.json(
            {
              error: "Business must be verified before submitting publications",
              code: "BUSINESS_NOT_APPROVED",
            },
            { status: 403 },
          );
        }
      }

      // Keep existing mutation contract explicit for unlinked places.
      if (shouldRejectUnlinkedPlaceForOfferMutation({
        role: user.role,
        status: data.status,
        ownerBusinessId: place.ownerBusinessId,
      })) {
        return NextResponse.json(
          {
            error: "Место не привязано к бизнес-профилю",
            code: "PLACE_NOT_LINKED_TO_BUSINESS",
          },
          { status: 422 },
        );
      }

      // Check image uniqueness within place
      if (data.coverImage) {
        const existingOfferWithCover = await prisma.offer.findFirst({
          where: {
            ...(place.id ? { placeId: place.id } : { placeId: null, ownerBusinessId: place.ownerBusinessId }),
            coverImage: data.coverImage,
          },
        });
        
        if (existingOfferWithCover) {
          return NextResponse.json(
            { error: "Это изображение уже используется в другом предложении" },
            { status: 400 }
          );
        }
      }
      
      // Check gallery images uniqueness (if gallery field exists in schema)
      // Note: This assumes gallery is stored as a JSON array field
      // Adjust based on actual schema implementation

      const productType =
        data.productType ??
        (data.campProgramType
          ? "CAMP"
          : data.kind === "EVENT_TICKET"
            ? "ONE_TIME_ACTIVITY"
            : data.kind === "CLASS"
              ? "REGULAR_ACTIVITY"
              : inferOfferProductType({ kind: "SERVICE" }));
      const dbKind = mapProductTypeToLegacyKind(productType);
      // Party offers: strict money on every save (draft included), exact kopecks, no zero main price.
      assertPartyOfferPayloadMoney({
        productType,
        singlePrice: data.singlePrice,
        partyPriceMode: data.partyPriceMode,
        pricingOptions: data.pricingMode === "MULTIPLE" ? data.pricingOptions : undefined,
      });
      // Party offers: safe media URLs on every save; a cover to submit or publish.
      assertPartyOfferPayloadMedia({ productType, coverImage: data.coverImage, gallery: data.gallery, videoUrl: data.videoUrl });

      // Calculate price fields
      let priceFrom: number | null = null;
      let priceTo: number | null = null;
      let priceMode: "FREE" | "EXACT" | "FROM" | "RANGE" | "NONE" | "UNKNOWN" | "ON_REQUEST" = "UNKNOWN";
      let priceItems: Prisma.InputJsonValue | typeof Prisma.DbNull = Prisma.DbNull;
      let priceText: string | null = null;

      if (data.campProgramType) {
        const values = getCampSessionPriceValues(data.campSessions);
        const normalized = normalizePublicationPrice({ priceItems: values.map((price) => ({ price })) });
        priceFrom = normalized.min;
        priceTo = normalized.max;
        priceMode = normalized.mode;
        priceItems = values.map((price) => ({ price })) as Prisma.InputJsonValue;
        priceText = priceFrom != null ? formatPriceFrom(priceFrom) : null;
      } else if (data.pricingMode === "SINGLE" && data.singlePrice !== undefined) {
        const normalized = normalizePublicationPrice({ mode: "EXACT", min: data.singlePrice });
        priceFrom = normalized.min;
        priceTo = normalized.max;
        priceMode = normalized.mode;
        priceText = data.singlePriceLabel || null;
      } else if (data.pricingMode === "MULTIPLE" && data.pricingOptions.length > 0) {
        const normalized = normalizePublicationPrice({ priceItems: data.pricingOptions });
        priceFrom = normalized.min;
        priceTo = normalized.max;
        priceMode = normalized.mode;
        priceItems = data.pricingOptions as Prisma.InputJsonValue;
        priceText = formatPriceFrom(priceFrom);
      }

      assertScheduleValid(data.schedule);

      if (productType === "PARTY_PACKAGE" && data.pricingMode !== "MULTIPLE" && data.partyPriceMode && data.partyPriceMode !== "RANGE") {
        const normalized = normalizePublicationPrice({ mode: data.partyPriceMode, min: data.singlePrice });
        priceFrom = normalized.min; priceTo = normalized.max; priceMode = normalized.mode;
      }
      if (data.status === "PENDING" || data.status === "PUBLISHED") {
        assertPartyOfferSubmittablePrice({ productType, priceMode, priceFrom, priceItems });
        assertPartyOfferSubmittableMedia({ productType, coverImage: data.coverImage });
      }
      if (data.packageComponents !== undefined && data.details) delete data.details.includedCategories;
      // Category fields are descriptive only: keep known keys and allowed values, never trust the client shape.
      if (data.details && "categoryFields" in data.details) {
        const fields = productType === "PARTY_SERVICE" ? sanitizePartyCategoryFields(data.category, data.details.categoryFields) : {};
        if (Object.keys(fields).length > 0) data.details.categoryFields = fields; else delete data.details.categoryFields;
      }
      const offer = await prisma.$transaction(async (tx) => {
        if (data.status === "PUBLISHED") await assertOfferPublicationQuota(tx, { placeId: place.id, ownerBusinessId: place.ownerBusinessId });
        const createdOffer = await tx.offer.create({
          data: {
            ...(place.id ? { placeId: place.id } : { ownerBusinessId: place.ownerBusinessId }),
            createRequestId: idempotencyKey ?? undefined,
            kind: dbKind,
            productType,
            contactSource: data.contactSource ?? "manual",
            contactPhone: data.contactPhone,
            contactPhoneLabel: data.contactPhoneLabel,
            contactPhone2: data.contactPhone2,
            contactPhone2Label: data.contactPhone2Label,
            contactPhone3: data.contactPhone3,
            contactPhone3Label: data.contactPhone3Label,
            contactWebsite: data.contactWebsite,
            contactSocialLinks: data.contactSocialLinks as Prisma.InputJsonValue | undefined,
            ...scheduleOfferColumns(data.schedule),
            title: data.title,
            venuePitch: data.venuePitch?.trim() || null,
            visitorNote: data.visitorNote?.trim() || null,
            // Основное описание (rich text) — в Offer.description; краткое — только если полного нет.
            description: data.description?.trim() ? data.description : data.shortDescription,
            ...(interestsCheck?.ok ? { interestSlugs: interestsCheck.slugs } : {}),
            coverImage: data.coverImage,
            galleryImages: data.gallery ?? [],
            videoUrl: data.videoUrl,
            priceCaption: data.priceCaption,
            promotionDetails: data.promotionDetails,
            promotionalOffer: data.promotionalOffer,
            priceFrom,
            priceTo,
            priceMode,
            currency: "BYN",
            priceItems,
            priceText,
            ...(() => {
              const age = normalizeAgePolicy({ agePolicy: data.agePolicy, ageMinMonths: data.ageMinMonths, ageMaxMonths: data.ageMaxMonths });
              return { agePolicy: age.agePolicy, ageMinMonths: age.ageMinMonths, ageMaxMonths: age.ageMaxMonths };
            })(),
            // After the general age: ages of the groups are more specific and win.
            ...classContentOfferColumns(data.classContent, productType),
            discoverySignalIds: data.discoverySignalIds,
            classChipSlugs: data.classChipSlugs,
            wizardCompletedSteps: data.wizardCompletedSteps ?? [],
            faqItems: faqItems as unknown as Prisma.InputJsonValue,
            details: data.details as Prisma.InputJsonValue | undefined,
            // PARTY_SERVICE/PARTY_PACKAGE: write filterable fields to Offer columns
            ...(productType === "PARTY_SERVICE" || productType === "PARTY_PACKAGE" ? {
              category: data.category ?? undefined,
              partyLocationType: data.partyLocationType ?? undefined,
              minChildren: data.minChildren ?? undefined,
              maxChildren: data.maxChildren ?? undefined,
              occasions: data.occasions ?? [],
            } : {}),
            status: data.status,
            ...(data.campProgramType
              ? {
                  campProgramType: data.campProgramType,
                  campSessions: data.campSessions as unknown as Prisma.InputJsonValue,
                  campSessionDuration: data.campSessionDuration,
                  campStayDuration: data.campStayDuration,
                  campPlacesCount: data.campPlacesCount,
                  campGroupSize: data.campGroupSize,
                  campDaySchedule: data.campDaySchedule,
                  campCanSelectDays: data.campCanSelectDays,
                  campHasExtendedCare: data.campHasExtendedCare,
                  accommodationProvided: data.accommodationProvided,
                  accommodationType: data.accommodationType,
                  accommodationAddress: data.accommodationAddress,
                  accommodationRooms: data.accommodationRooms,
                  campIncludedMeals: data.campIncludedMeals,
                  campSafetyInfo: data.campSafetyInfo,
                  campMedicalInfo: data.campMedicalInfo,
                  accommodationConditions: data.accommodationConditions,
                  mealInfo: data.mealInfo,
                  transferInfo: data.transferInfo,
                  whatToBring: data.whatToBring,
                }
              : {}),
            ...(data.status === "PUBLISHED" ? { publishedAt: new Date() } : {}),
          },
          select: {
            id: true,
            title: true,
            status: true,
            slug: true,
            publishedAt: true,
          },
        });

        await syncOfferPersistenceLayer({
          db: tx,
          offerId: createdOffer.id,
          actorUserId: user.id,
          productType,
          requestedPlacements: data.requestedPlacements,
        });
        if (canPublishContentDirectly(user.role)) {
          // Staff publication is the moderation decision (LX-01).
          await approveRequestedBirthdayPlacementInTx(tx, createdOffer.id, { id: user.id, role: user.role }, "offer.direct_publish");
        }

        if (data.packageComponents !== undefined) {
          await savePackageComponents(tx, createdOffer.id, data.packageComponents, [], true);
        }
        if (data.categoryIds !== undefined) {
          await syncOfferCategories({
            db: tx,
            offerId: createdOffer.id,
            productType,
            categoryIds: data.categoryIds,
          });
        }

        await applyOfferSchedule({
          db: tx,
          offerId: createdOffer.id,
          input: data.schedule,
          externalUrlNeedsModeration: false,
        });

        // CAMP: project campSessions JSON (canon) into queryable OfferSession rows
        if (data.campProgramType) {
          await projectCampSessions(tx, createdOffer.id, data.campSessions);
        }

        return tx.offer.findUniqueOrThrow({
          where: { id: createdOffer.id },
          select: {
            id: true,
            title: true,
            status: true,
            slug: true,
            publishedAt: true,
            productType: true,
            placements: true,
            place: {
              select: {
                id: true,
                title: true,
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

      // Auto-assign slug only on first meaningful title fill (idempotent).
      if (offer.title.trim()) {
        if (offer.status === "PUBLISHED") {
          runAfterPublishResponse("publish:offer", "ensure published offer slug", () =>
            ensurePublishedOfferHasSlug(offer.id),
          );
        } else {
          runAfterPublishResponse("publish:offer", "assign draft offer slug", () =>
            assignOfferSlugIfMissing(offer.id, offer.title.trim()),
          );
        }
      }

      // Operational alert only for manual business submissions that actually
      // enter moderation. Import/parser pipelines do not use this business route.
      if (!isPlatformContentStaff(user.role) && offer.status === "PENDING") {
        try {
          await notifyAdminsPublicationSubmitted({
            publicationType: "OFFER",
            publicationId: offer.id,
            publicationTitle: offer.title,
          });
        } catch (error) {
          console.error("[offer-create] admin moderation notification failed:", error);
        }
      }
      timer.mark("notifications");

      // Sync media usage if cover or gallery provided (don't block on errors)
      if (data.coverImage || (data.gallery && data.gallery.length > 0) || data.classContent?.teachers?.length) {
        try {
          await syncOfferMediaUsage(offer.id);
        } catch (error) {
          console.error(`Failed to sync media usage for offer ${offer.id}:`, error);
        }
      }

      timer.mark("response");
      timer.log({ status: offer.status });

      return NextResponse.json(offer);
    }

    if (data.source === "PLACE") {
      return NextResponse.json({ error: "Выберите место для предложения", code: "PLACE_REQUIRED" }, { status: 422 });
    }

    // TODO: Handle EVENT source when event API is available
    return NextResponse.json({ error: "Event source not yet supported" }, { status: 400 });

  } catch (error) {
    timer.log({ error: 1 });
    console.error("Create offer error:", error);
    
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

export async function GET(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    
    if (!user) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    if (isPlatformContentStaff(user.role)) {
      const offers = await prisma.offer.findMany({
        include: {
          place: {
            select: {
              id: true,
              title: true,
              city: {
                select: {
                  slug: true,
                },
              },
            },
          },
          placements: true,
        },
        orderBy: { createdAt: "desc" },
      });
      return NextResponse.json(offers);
    }

    const businessId = await getUserBusinessId(user.id);
    const userPlaces = await prisma.place.findMany({
      where: {
        OR: [
          { createdByUserId: user.id },
          ...(businessId ? [{ ownerBusinessId: businessId }] : []),
        ],
      },
      select: { id: true },
    });

    const placeIds = userPlaces.map((p) => p.id);

    const offers =
      placeIds.length > 0 || businessId
        ? await prisma.offer.findMany({
            where: {
              OR: [{ placeId: { in: placeIds } }, ...(businessId ? [{ placeId: null, ownerBusinessId: businessId }] : [])],
            },
            include: {
              place: {
                select: {
                  id: true,
                  title: true,
                  city: {
                    select: {
                      slug: true,
                    },
                  },
                },
              },
              placements: true,
            },
            orderBy: { createdAt: "desc" },
          })
        : [];

    return NextResponse.json(offers);

  } catch (error) {
    console.error("Get offers error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
