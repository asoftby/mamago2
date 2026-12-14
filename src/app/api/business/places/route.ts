import { recordBusinessContentActivity } from "@/server/services/business/businessContentAssistantActivity.service";
import { checkBusinessToolPermission } from "@/server/permissions/business-permissions";
/**
 * POST /api/business/places - Create new Place (DRAFT or PENDING)
 * GET /api/business/places - List my Places
 *
 * IMPORTANT: POST should only be called when user explicitly clicks "Save Draft" or "Submit"
 * Never call this automatically on page load or component mount
 *
 * Idempotency: Uses createRequestId to prevent duplicate creation
 */

import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/server";
import prisma from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { AgePolicy, ContentStatus, PlaceKind, LocationSource, MediaEntityType } from "@prisma/client";
import { normalizeAgePolicy } from "@/lib/age/agePolicy";
import { updatePlaceLocation } from "@/services/place/placeLocation.service";
import { generatePlaceSlug } from "@/lib/slug/placeSlugService";
import { attachMediaToEntity } from "@/lib/media/mediaRegistry";
import { isMediaAssetCuid } from "@/lib/media/isMediaAssetCuid";
import { ensureMediaAssetForStoredFileUrl } from "@/lib/media/ensureMediaAssetForStoredFileUrl";
import { extractMediaRelativePathFromUrl } from "@/server/media/media-storage";
import { deriveShortAddress } from "@/lib/place/placeAddressLabel";
import { canPublishContentDirectly } from "@/lib/auth/businessContentAccess";
import { getUserBusinessId } from "@/lib/auth/placeAccess";
import {
  nextResponseFromBusinessAccessError,
  requireBusinessPermission,
} from "@/server/permissions/business-permissions";
import {
  validatePlaceCategories,
  validatePlaceCategoriesDraft,
} from "@/lib/validation/placeCategoryValidation";
import { createPublishTimer, runAfterPublishResponse } from "@/server/utils/publishPipeline";
import { syncPlaceMediaUsage } from "@/server/services/media/media-usage.service";
import { normalizePlacePhoneFields } from "@/lib/place/placePhones";
import { normalizeFaqItems } from "@/lib/faq/faqItems";
import {
  mapToCreatePayload as mapOpeningHoursToCreatePayload,
  validateOpeningHours,
} from "@/lib/openingHours";
import type { OpeningHoursData } from "@/components/openingHours";
import { normalizePublicationPrice } from "@/domain/pricing/normalizedPrice";

async function finalizePublishedPlaceSlugIfNeeded(placeId: string, isPublished: boolean) {
  if (!isPublished) return;
  const { assignSlugOnPublish } = await import("@/lib/slug/placeSlugService");
  await assignSlugOnPublish(placeId);
}

export async function POST(request: NextRequest) {
  const timer = createPublishTimer("publish:place");
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "UNAUTHORIZED", message: "Authentication required" }, { status: 401 });
    }
    if (!(await checkBusinessToolPermission(user, "content.create"))) {
      return NextResponse.json({ error: "FORBIDDEN", message: "Business content access required" }, { status: 403 });
    }

    const body = await request.json();
    const { createRequestId, status, data } = body;

    // Validate required fields
    if (!createRequestId) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "createRequestId is required" },
        { status: 400 }
      );
    }

    const allowedSubmitStatuses = [
      "PENDING",
      ...(canPublishContentDirectly(user.role) ? (["PUBLISHED"] as const) : []),
    ];
    if (
      !status ||
      !(
        status === "DRAFT" ||
        allowedSubmitStatuses.includes(status as "PENDING" | "PUBLISHED")
      )
    ) {
      return NextResponse.json(
        {
          error: "VALIDATION_ERROR",
          message: canPublishContentDirectly(user.role)
            ? "status must be DRAFT, PENDING, or PUBLISHED"
            : "status must be DRAFT or PENDING",
        },
        { status: 400 }
      );
    }

    if (!data || typeof data !== "object") {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "data is required" },
        { status: 400 }
      );
    }

    const isDraft = status === "DRAFT";
    const isPublished = status === "PUBLISHED";

    // PENDING / PUBLISHED: full profile required. DRAFT: allow empty — DB still needs strings (category defaults to "other").
    if (!isDraft) {
      const t = String(data.title ?? "").trim();
      const c = String(data.category ?? "").trim();
      const s = String(data.shortDesc ?? "").trim();
      if (!t || !c || !s) {
        return NextResponse.json(
          { error: "VALIDATION_ERROR", message: "data.title, data.category, and data.shortDesc are required" },
          { status: 400 }
        );
      }

      // Валидация категорий для PENDING/PUBLISHED
      const categoryValidation = await validatePlaceCategories({
        primaryCategoryId: data.primaryCategoryId,
        subcategoryIds: data.subcategoryIds,
      });

      if (!categoryValidation.valid) {
        return NextResponse.json(
          {
            error: "CATEGORY_VALIDATION_ERROR",
            message: categoryValidation.error,
            details: categoryValidation.details,
          },
          { status: 400 }
        );
      }
    } else {
      // Валидация категорий для DRAFT (более мягкая)
      const categoryValidation = await validatePlaceCategoriesDraft({
        primaryCategoryId: data.primaryCategoryId,
        subcategoryIds: data.subcategoryIds,
      });

      if (!categoryValidation.valid) {
        return NextResponse.json(
          {
            error: "CATEGORY_VALIDATION_ERROR",
            message: categoryValidation.error,
            details: categoryValidation.details,
          },
          { status: 400 }
        );
      }
    }

    const d = isDraft
      ? {
          ...data,
          title: String(data.title ?? "").trim(),
          shortDesc: String(data.shortDesc ?? "").trim(),
          category: String(data.category ?? "").trim() || "other",
        }
      : data;
    const normalizedPrice = normalizePublicationPrice({ priceItems: d.priceItems });
    const phones = normalizePlacePhoneFields(d);
    const faqItems = normalizeFaqItems(d.faqItems);
    const openingHoursData =
      d.openingHoursData === undefined ? undefined : (d.openingHoursData as OpeningHoursData | null);

    if (openingHoursData) {
      const openingHoursValidation = validateOpeningHours(openingHoursData);
      if (!openingHoursValidation.valid) {
        return NextResponse.json(
          {
            error: "OPENING_HOURS_VALIDATION_ERROR",
            message: "Opening hours validation failed",
            details: openingHoursValidation.errors,
          },
          { status: 400 }
        );
      }
    }
    timer.mark("validate");
    const normalizedAge = normalizeAgePolicy({
      agePolicy: Object.values(AgePolicy).includes(d.agePolicy) ? d.agePolicy : AgePolicy.UNKNOWN,
      ageTags: Array.isArray(d.ageTags) ? d.ageTags : [],
    });

    // Get user's business (if exists)
    const businessId = await getUserBusinessId(user.id);
    console.log("[places/POST] User business:", businessId);

    if (businessId) {
      try {
        await requireBusinessPermission(user, businessId, "content.create");
      } catch (e) {
        const denied = nextResponseFromBusinessAccessError(e);
        if (denied) return denied;
        throw e;
      }
    }

    // Idempotency check: if place with this createRequestId already exists, return it
    const existingPlace = await prisma.place.findFirst({
      where: {
        createdByUserId: user.id,
        createRequestId,
      },
    });

    if (existingPlace) {
      console.log("[places/POST] ⚡ Idempotent request - returning existing place:", existingPlace.id);
      return NextResponse.json({ place: existingPlace });
    }

    console.log("[places/POST] Creating place for user:", user.id, "title:", d.title, "status:", status);

    // Extract short address from formatted address
    const shortAddress = deriveShortAddress(d.formattedAddr);
    console.log("[places/POST] Extracted shortAddress:", shortAddress);

    // Slug will be generated on publish, not on creation
    const slug = null;
    console.log("[places/POST] Slug will be generated on publish");

    // Determine location source
    const locationSource: LocationSource = d.googlePlaceId ? "GOOGLE" : "MANUAL";

    // Create Place with all provided data
    const place = await prisma.place.create({
      data: {
        createdByUserId: user.id,
        ownerBusinessId: businessId,
        createRequestId,
        status: status as ContentStatus,
        slug,

        // Step 1 fields
        title: d.title,
        shortAddress,
        category: d.category,
        shortDesc: d.shortDesc,
        description: d.description || null,
        ageTags: normalizedAge.ageTags,
        agePolicy: normalizedAge.agePolicy,
        visitFormats: d.visitFormats || [],
        primaryCategoryId: d.primaryCategoryId || null,
        discoverySignalIds: Array.isArray(d.discoverySignalIds) ? d.discoverySignalIds : [],
        faqItems: faqItems as unknown as Prisma.InputJsonValue,

        // Step 2 fields
        lat: d.lat || null,
        lng: d.lng || null,
        googlePlaceId: d.googlePlaceId || null,
        formattedAddr: d.formattedAddr || null,
        addressJson: d.addressJson || null,
        customAddress: d.customAddress || null,
        locationSource,
        cityId: d.cityId || null,
        districtAutoId: d.districtAutoId || null,
        districtManualId: d.districtManualId || null,
        metroAutoId: d.metroAutoId || null,
        metroAutoDistanceM: d.metroAutoDistanceM || null,
        metroManualId: d.metroManualId || null,
        metroManualDistanceM: d.metroManualDistanceM || null,
        googleRating: d.googleRating || null,
        googleUserRatingsTotal: d.googleUserRatingsTotal || null,
        googleReviewsJson: d.googleReviewsJson || null,
        googleReviewsSyncedAt: d.googleReviewsSyncedAt || null,
        googleMapsUri: d.googleMapsUri || null,
        priceFrom: normalizedPrice.min,
        priceTo: normalizedPrice.max,
        priceMode: normalizedPrice.mode,
        currency: "BYN",
        priceItems: d.priceItems as Prisma.InputJsonValue | undefined,

        // Step 3: не пишем временный/чужой id — выставит аттач temp media или ветка MediaAsset
        logoImageId: d.wizardSessionId ? null : d.logoImageId || null,

        // Step 4 fields
        phone: phones.phone,
        phoneLabel: phones.phoneLabel,
        phone2: phones.phone2,
        phone2Label: phones.phone2Label,
        phone3: phones.phone3,
        phone3Label: phones.phone3Label,
        website: d.website || null,
        instagramHandle: d.instagramHandle || null,
        instagramUrl: d.instagramUrl || null,
        reelsUrl: d.reelsUrl || null,

        // Hierarchy
        placeKind: d.placeKind || PlaceKind.STANDALONE,
        floor: d.floor || null,
        unit: d.unit || null,
      },
    });

    if (openingHoursData) {
      const openingHours = await prisma.openingHours.create({
        data: mapOpeningHoursToCreatePayload(openingHoursData),
        select: { id: true },
      });

      await prisma.place.update({
        where: { id: place.id },
        data: { openingHoursId: openingHours.id },
      });
    }

    console.log("[places/POST] ✅ Created place:", place.id, "status:", place.status);
    timer.mark("db");

    // Save subcategories if provided
    const subcategoryIds: string[] = Array.isArray(d.subcategoryIds) ? d.subcategoryIds.slice(0, 3) : [];
    if (subcategoryIds.length > 0) {
      await prisma.placeSubcategory.createMany({
        data: subcategoryIds.map((categoryId: string, position: number) => ({
          placeId: place.id,
          categoryId,
          position,
        })),
        skipDuplicates: true,
      });
    }

    let attachedLogoImageId: string | null = null;

    // Attach temp media if wizardSessionId provided
    if (d.wizardSessionId) {
      console.log("[places/POST] 📎 Attaching temp media from session:", d.wizardSessionId);

      try {
        // Get all temp media for this session
        const tempMedia = await prisma.tempMedia.findMany({
          where: {
            ownerUserId: user.id,
            wizardSessionId: d.wizardSessionId,
            status: "TEMP",
          },
          orderBy: [
            { kind: "asc" },
            { sortOrder: "asc" },
          ],
        });

        console.log("[places/POST] Found ${tempMedia.length} temp media items");

        // Convert temp media to PlaceImages
        const placeImages = await Promise.all(
          tempMedia.map(async (media) => {
            const kind = media.kind === "PLACE_LOGO" ? "LOGO" : "GALLERY";

            const placeImage = await prisma.placeImage.create({
              data: {
                placeId: place.id,
                kind,
                url: media.url,
                width: media.width,
                height: media.height,
                blurhash: media.blurhash,
                sortOrder: media.sortOrder,
              },
            });

            // Register usage in media library
            try {
              let mediaAsset = await prisma.mediaAsset.findFirst({
                where: {
                  OR: [{ storageKey: media.url }, { publicUrl: media.url }],
                },
              });

              if (
                !mediaAsset &&
                typeof media.url === "string" &&
                extractMediaRelativePathFromUrl(media.url)
              ) {
                mediaAsset = await ensureMediaAssetForStoredFileUrl({
                  publicUrl: media.url,
                  uploadedById: user.id,
                  userRole: user.role,
                  width: media.width,
                  height: media.height,
                  originalName:
                    kind === "LOGO" ? "place-logo.webp" : "place-gallery.webp",
                });
              }

              if (mediaAsset) {
                await attachMediaToEntity({
                  mediaId: mediaAsset.id,
                  entityType: MediaEntityType.PLACE,
                  entityId: place.id,
                  field: kind === "LOGO" ? "logo" : "gallery",
                });
              }
            } catch (mediaError) {
              console.error("Failed to register media usage:", mediaError);
            }

            return placeImage;
          })
        );

        // Update logoImageId if logo was uploaded
        const logoImage = placeImages.find((img) => img.kind === "LOGO");
        if (logoImage) {
          attachedLogoImageId = logoImage.id;
          await prisma.place.update({
            where: { id: place.id },
            data: { logoImageId: logoImage.id },
          });
          console.log("[places/POST] ✅ Set logoImageId:", logoImage.id);
        }

        // Mark temp media as attached
        await prisma.tempMedia.updateMany({
          where: {
            ownerUserId: user.id,
            wizardSessionId: d.wizardSessionId,
            status: "TEMP",
          },
          data: {
            status: "ATTACHED",
            placeId: place.id,
          },
        });

        console.log("[places/POST] ✅ Attached ${placeImages.length} images to place");
      } catch (attachError) {
        console.error("[places/POST] ⚠️ Failed to attach temp media (non-fatal):", attachError);
        // Continue - place is created, images can be uploaded later
      }
    }
    if (!attachedLogoImageId && isMediaAssetCuid(d.logoImageId)) {
      try {
        const mediaAsset = await prisma.mediaAsset.findFirst({
          where: {
            id: d.logoImageId,
            status: "ACTIVE",
          },
          select: {
            id: true,
            publicUrl: true,
            width: true,
            height: true,
          },
        });
        const url = mediaAsset?.publicUrl?.trim();
        if (mediaAsset && url) {
          const logoImage = await prisma.placeImage.create({
            data: {
              placeId: place.id,
              kind: "LOGO",
              url,
              width: mediaAsset.width,
              height: mediaAsset.height,
              sortOrder: 0,
            },
            select: { id: true },
          });

          await Promise.all([
            prisma.place.update({
              where: { id: place.id },
              data: { logoImageId: logoImage.id },
            }),
            attachMediaToEntity({
              mediaId: mediaAsset.id,
              entityType: MediaEntityType.PLACE,
              entityId: place.id,
              field: "logo",
            }),
          ]);
          attachedLogoImageId = logoImage.id;
        }
      } catch (mediaLibraryError) {
        console.error("[places/POST] ⚠️ Failed to attach media library logo:", mediaLibraryError);
      }
    }
    timer.mark("media");

    // Run geo enrichment if location data exists BUT enrichment data is missing
    // If wizard already provided cityId/districtAutoId/metroAutoId, skip enrichment
    const needsEnrichment = place.lat && place.lng && !place.cityId;

    if (needsEnrichment) {
      console.log("[places/POST] 🌍 Running geo enrichment for place:", place.id);
      console.log("[places/POST] Location data:", {
        lat: place.lat,
        lng: place.lng,
        googlePlaceId: place.googlePlaceId,
        formattedAddr: place.formattedAddr,
        hasAddressJson: !!place.addressJson,
      });

      runAfterPublishResponse("publish:place", "geo enrichment", async () => {
        const enrichedPlace = await updatePlaceLocation(place.id, {
          lat: place.lat as number, // TypeScript: we know it's not null from needsEnrichment check
          lng: place.lng as number, // TypeScript: we know it's not null from needsEnrichment check
          googlePlaceId: place.googlePlaceId,
          formattedAddr: place.formattedAddr,
          addressJson: place.addressJson as Record<string, unknown> | null,
          countryCode: place.countryCode,
        });

        if (enrichedPlace) {
          console.log("[places/POST] ✅ Geo enrichment complete");
          console.log("[places/POST] Enriched data:", {
            cityId: enrichedPlace.cityId,
            districtAutoId: enrichedPlace.districtAutoId,
            metroAutoId: enrichedPlace.metroAutoId,
            metroAutoDistanceM: enrichedPlace.metroAutoDistanceM,
          });
        }
      });
    } else if (place.lat && place.lng && place.cityId) {
      console.log("[places/POST] ℹ️ Skipping geo enrichment (data already provided by wizard)");
      console.log("[places/POST] Existing geo data:", {
        cityId: place.cityId,
        districtAutoId: place.districtAutoId,
        metroAutoId: place.metroAutoId,
        metroAutoDistanceM: place.metroAutoDistanceM,
      });
    } else {
      console.log("[places/POST] ℹ️ Skipping geo enrichment (no location data)");
    }

    await finalizePublishedPlaceSlugIfNeeded(place.id, isPublished);
    timer.mark("status");

    // Sync media usage if logo was attached (don't block on errors)
    if (attachedLogoImageId || isMediaAssetCuid(d.logoImageId)) {
      try {
        await syncPlaceMediaUsage(place.id);
      } catch (error) {
        console.error(`Failed to sync media usage for place ${place.id}:`, error);
      }
    }

    timer.mark("response");
    timer.log({ status: place.status, created: 1 });

    await recordBusinessContentActivity(user, "place", place.id);
    return NextResponse.json({ place });
  } catch (error) {
    timer.log({ error: 1 });
    console.error("[places/POST] ❌ Create place error:", error);

    // Handle unique constraint violation (shouldn't happen with idempotency check, but just in case)
    if (error instanceof Error && error.message.includes("Unique constraint")) {
      return NextResponse.json(
        { error: "DUPLICATE_REQUEST", message: "Place with this createRequestId already exists" },
        { status: 409 }
      );
    }

    const errorCode =
      typeof error === "object" && error !== null && "code" in error
        ? String((error as { code?: unknown }).code)
        : undefined;
    const errorMessage = error instanceof Error ? error.message : "Unknown error";

    return NextResponse.json(
      {
        error: "INTERNAL_SERVER_ERROR",
        message: errorMessage,
        code: errorCode,
        details:
          process.env.NODE_ENV === "development"
            ? {
                name: error instanceof Error ? error.name : undefined,
                message: errorMessage,
                stack: error instanceof Error ? error.stack : undefined,
              }
            : undefined,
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
    if (!(await checkBusinessToolPermission(user, "business.view"))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status");

    // Get user's business
    const businessId = await getUserBusinessId(user.id);

    if (businessId) {
      try {
        await requireBusinessPermission(user, businessId, "business.view");
      } catch (e) {
        const denied = nextResponseFromBusinessAccessError(e);
        if (denied) return denied;
        throw e;
      }
    }

    const places = await prisma.place.findMany({
      where: {
        // Show places created by user OR owned by their business
        OR: [
          { createdByUserId: user.id },
          ...(businessId ? [{ ownerBusinessId: businessId }] : []),
        ],
        ...(status && { status: status as ContentStatus }),
      },
      include: {
        images: {
          where: { kind: "LOGO" },
          take: 1,
        },
        _count: {
          select: {
            images: true,
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    // Enrich places with displayTitle
    const { enrichPlacesWithDisplayTitle } = await import("@/lib/placeHelpers");
    const enrichedPlaces = await enrichPlacesWithDisplayTitle(prisma, places);

    return NextResponse.json({ places: enrichedPlaces });
  } catch (error) {
    console.error("List places error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
