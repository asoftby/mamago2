import prisma from "@/lib/prisma";
import { applyPlaceMediaSelection, PlaceMediaSelectionError } from "./placeMediaSelection";
import { syncPlaceMediaUsage } from "./media/media-usage.service";
import type { Role } from "@prisma/client";
import { PlaceRevisionStatus, LocationSource, PlaceKind, Prisma } from "@prisma/client";
import { canManagePlaceAsync } from "@/lib/auth/placeAccess";
import type { PlaceImage, PlaceRevisionImage, OpeningHoursRule, OpeningHoursInterval } from "../types";
import {
  notifyPlaceUpdateApproved,
  notifyPlaceUpdateNeedsRevision,
  notifyPlaceUpdateRejected,
} from "./notification.service";
import { mapToCreatePayload } from "@/lib/openingHours";
import { deriveShortAddress, pickReadableAddress } from "@/lib/place/placeAddressLabel";
import { normalizePlacePhoneFields } from "@/lib/place/placePhones";
import { normalizeFaqItems } from "@/lib/faq/faqItems";
import { normalizeAgePolicy } from "@/lib/age/agePolicy";
import { validatePlaceCategories, validatePlaceCategoriesDraft } from "@/lib/validation/placeCategoryValidation";
import { normalizePublicationPrice } from "@/domain/pricing/normalizedPrice";
import { normalizeInstagramUsername } from "@/lib/instagram/extractUsername";
import { PriceDataInputSchema } from "@/lib/priceItems";
import { ensureUniquePlaceSlug } from "@/lib/slug/placeSlugService";
import { syncPlaceCanonical, syncOfferCanonical } from "@/lib/seo/syncEntityCanonical";

export class PlaceRevisionValidationError extends Error {}

async function businessOwnerUserId(businessId: string): Promise<string> {
  const business = await prisma.business.findUniqueOrThrow({ where: { id: businessId }, select: { ownerUserId: true } });
  return business.ownerUserId;
}

/** Moderation decision refused: the revision is missing, or no longer the one being reviewed. */
export class PlaceRevisionModerationError extends Error {
  constructor(readonly code: "NOT_FOUND" | "CONFLICT", message: string) {
    super(message);
  }
}

/** `placeId` from the request path, when the route has one: a decision must never land on another place. */
type ModerationTarget = { placeId?: string };

function assertModeratableRevision<T extends { placeId: string; status: PlaceRevisionStatus }>(
  revision: T | null,
  target: ModerationTarget,
): asserts revision is T {
  if (!revision || (target.placeId !== undefined && revision.placeId !== target.placeId)) {
    throw new PlaceRevisionModerationError("NOT_FOUND", "Изменения места не найдены");
  }
  if (revision.status !== "PENDING") {
    throw new PlaceRevisionModerationError("CONFLICT", "По этим изменениям уже принято решение. Обновите страницу.");
  }
}

/** Compare-and-set on the loaded row, so two moderators cannot both decide on one revision. */
async function claimPendingRevision(
  tx: Prisma.TransactionClient,
  revision: { id: string; updatedAt: Date },
  data: Prisma.PlaceRevisionUncheckedUpdateManyInput,
) {
  const claimed = await tx.placeRevision.updateMany({
    where: { id: revision.id, status: "PENDING", updatedAt: revision.updatedAt },
    data,
  });
  if (claimed.count !== 1) {
    throw new PlaceRevisionModerationError("CONFLICT", "Изменения места обновились. Обновите страницу и проверьте их ещё раз.");
  }
}

/**
 * Data structure for revision snapshot fields
 */
export interface PlaceRevisionData {
  title?: string;
  category?: string;
  primaryCategoryId?: string | null;
  subcategoryIds?: string[];
  priceItems?: Prisma.InputJsonValue | null;
  shortDesc?: string;
  description?: string | null;
  logoImageId?: string | null;
  googlePlaceId?: string | null;
  lat?: number | null;
  lng?: number | null;
  formattedAddr?: string | null;
  addressJson?: Prisma.InputJsonValue | null;
  countryCode?: string | null;
  cityId?: string | null;
  locationSource?: LocationSource;
  customAddress?: string | null;
  districtAutoId?: string | null;
  districtManualId?: string | null;
  metroAutoId?: string | null;
  metroAutoDistanceM?: number | null;
  metroManualId?: string | null;
  metroManualDistanceM?: number | null;
  placeKind?: PlaceKind;
  parentPlaceId?: string | null;
  unitLabel?: string | null;
  floor?: string | null;
  unit?: string | null;
  phone?: string | null;
  phoneLabel?: string | null;
  phone2?: string | null;
  phone2Label?: string | null;
  phone3?: string | null;
  phone3Label?: string | null;
  website?: string | null;
  instagramHandle?: string | null;
  instagramUrl?: string | null;
  reelsUrl?: string | null;
  ageTags?: string[];
  agePolicy?: import("@prisma/client").AgePolicy;
  visitFormats?: string[];
  activityTypes?: string[];
  placeGroupId?: string | null;
  faqItems?: Prisma.InputJsonValue | null;
}

// Structural type used only for fingerprinting — must be compatible with
// PlaceRevisionImage rows and with TempMedia mapped to revision-image shape.
interface RevisionImageLike {
  url: string;
  kind: string;
  sortOrder: number;
}

/**
 * Canonical fingerprint for a set of revision images.
 * Sort by (sortOrder, kind, url) so the comparison is order-independent
 * with respect to insertion order while still respecting user-visible sortOrder.
 */
function computeRevisionImageFingerprint(images: RevisionImageLike[]): string {
  return images
    .slice()
    .sort((a, b) => {
      if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
      if (a.kind < b.kind) return -1;
      if (a.kind > b.kind) return 1;
      return a.url < b.url ? -1 : a.url > b.url ? 1 : 0;
    })
    .map((img) => `${img.sortOrder}|${img.kind}|${img.url}`)
    .join(",");
}

// Minimal structural type for opening-hours fingerprinting.
// Compatible with the Prisma-included OpeningHours + rules + intervals shape.
interface OpeningHoursLike {
  mode: string;
  timezone: string;
  note?: string | null;
  rules: Array<{
    dayOfWeek: string;
    isOpen: boolean;
    allDay: boolean;
    intervals: Array<{ startTime: string; endTime: string }>;
  }>;
}

/**
 * Canonical fingerprint for an opening-hours record (rules only, no exceptions).
 * Exceptions are intentionally excluded: the approval path does not copy them from
 * revision to place, so they must not affect whether the main schedule is rewritten.
 *
 * Only isOpen=true rules are considered — mapToCreatePayload never writes isOpen=false
 * rules, so the DB never stores them. Filtering here keeps both sides comparable.
 */
function computeOpeningHoursFingerprint(oh: OpeningHoursLike | null): string {
  if (!oh) return "";
  const rules = oh.rules
    .filter((r) => r.isOpen)
    .slice()
    .sort((a, b) => (a.dayOfWeek < b.dayOfWeek ? -1 : a.dayOfWeek > b.dayOfWeek ? 1 : 0))
    .map((r) => {
      const ivs = r.allDay
        ? "allDay"
        : r.intervals.map((i) => `${i.startTime}~${i.endTime}`).join("+");
      return `${r.dayOfWeek}:${ivs}`;
    })
    .join("|");
  return `${oh.mode}!${oh.timezone}!${oh.note ?? ""}!${rules}`;
}

/**
 * Get active revision for a Place (DRAFT, PENDING, or NEEDS_REVISION)
 * Returns null if no active revision exists
 */
export async function getActiveRevision(placeId: string) {
  return prisma.placeRevision.findFirst({
    where: {
      placeId,
      status: {
        in: ["DRAFT", "PENDING", "NEEDS_REVISION"],
      },
    },
    include: {
      images: {
        orderBy: { sortOrder: "asc" },
      },
    },
  });
}

/**
 * Check if Place has an active revision
 */
export async function hasActiveRevision(placeId: string): Promise<boolean> {
  const count = await prisma.placeRevision.count({
    where: {
      placeId,
      status: {
        in: ["DRAFT", "PENDING", "NEEDS_REVISION"],
      },
    },
  });
  return count > 0;
}

/**
 * Get or create active revision for a published Place
 * Enforces one-active-revision rule
 * Creates snapshot from current Place data if no active revision exists
 */
export async function getOrCreatePlaceRevision(
  placeId: string,
  user: { id: string; role: Role }
) {
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "Place" WHERE id = ${placeId} FOR UPDATE`;
    // Get the Place with ownership check
    const place = await tx.place.findUnique({
      where: { id: placeId },
      include: {
        images: {
          orderBy: { sortOrder: "asc" },
        },
      },
    });

    if (!place) {
      throw new Error("Place not found");
    }

    const canManage = await canManagePlaceAsync(user, place);
    if (!canManage) {
      throw new Error("Unauthorized: not place owner");
    }

    if (place.status !== "PUBLISHED") {
      throw new Error("Can only create revisions for published Places");
    }

    // Check for existing active revision
    const existingRevision = await tx.placeRevision.findFirst({
      where: { placeId, status: { in: ["DRAFT", "PENDING", "NEEDS_REVISION"] } },
      include: { images: { orderBy: { sortOrder: "asc" } } },
    });
    if (existingRevision) {
      return existingRevision;
    }

    // Create new revision from current Place data
    const revision = await tx.placeRevision.create({
      data: {
        placeId,
        status: "DRAFT",
        // Snapshot current Place data
        title: place.title,
        category: place.category,
        shortDesc: place.shortDesc,
        description: place.description,
        logoImageId: null,
        googlePlaceId: place.googlePlaceId,
        lat: place.lat,
        lng: place.lng,
        formattedAddr: place.formattedAddr,
        addressJson: place.addressJson ?? Prisma.DbNull,
        countryCode: place.countryCode,
        cityId: place.cityId,
        locationSource: place.locationSource,
        customAddress: place.customAddress,
        districtAutoId: place.districtAutoId,
        districtManualId: place.districtManualId,
        metroAutoId: place.metroAutoId,
        metroAutoDistanceM: place.metroAutoDistanceM,
        metroManualId: place.metroManualId,
        metroManualDistanceM: place.metroManualDistanceM,
        placeKind: place.placeKind,
        parentPlaceId: place.parentPlaceId,
        unitLabel: place.unitLabel,
        floor: place.floor,
        unit: place.unit,
        phone: place.phone,
        phoneLabel: place.phoneLabel,
        phone2: place.phone2,
        phone2Label: place.phone2Label,
        phone3: place.phone3,
        phone3Label: place.phone3Label,
        website: place.website,
        instagramHandle: place.instagramHandle,
        instagramUrl: place.instagramUrl,
        reelsUrl: place.reelsUrl,
        ageTags: place.ageTags,
        agePolicy: place.agePolicy,
        visitFormats: place.visitFormats,
        activityTypes: place.activityTypes,
        faqItems: place.faqItems ?? Prisma.DbNull,
        placeGroupId: place.placeGroupId,
        // Copy images
        images: {
          create: place.images.map((img: PlaceImage) => ({
            kind: img.kind,
            url: img.url,
            width: img.width,
            height: img.height,
            blurhash: img.blurhash,
            sortOrder: img.sortOrder,
          })),
        },
      },
      include: {
        images: {
          orderBy: { sortOrder: "asc" },
        },
      },
    });

    const logo = revision.images.find(image => image.kind === "LOGO");
    if (!logo) return revision;
    return tx.placeRevision.update({
      where: { id: revision.id }, data: { logoImageId: logo.id },
      include: { images: { orderBy: { sortOrder: "asc" } } },
    });
  });
}

/**
 * Save revision draft (update fields)
 * Only allowed for DRAFT or NEEDS_REVISION status
 */
export async function savePlaceRevisionDraft(
  revisionId: string,
  data: PlaceRevisionData & { wizardSessionId?: string; mediaSelection?: unknown },
  user: { id: string; role: Role }
) {
  // Get revision with ownership check
  const revision = await prisma.placeRevision.findUnique({
    where: { id: revisionId },
    include: {
      place: {
        select: {
          createdByUserId: true,
          ownerBusinessId: true,
        },
      },
    },
  });

  if (!revision) {
    throw new Error("Revision not found");
  }

  const canManage = await canManagePlaceAsync(user, revision.place);
  if (!canManage) {
    throw new Error("Unauthorized: not place owner");
  }

  if (revision.status !== "DRAFT" && revision.status !== "NEEDS_REVISION") {
    throw new Error(
      `Cannot edit revision with status: ${revision.status}. Only DRAFT and NEEDS_REVISION can be edited.`
    );
  }

  // Extract wizardSessionId if provided
  const { wizardSessionId, mediaSelection, ...revisionData } = data;
  const hasPhoneFieldUpdates =
    revisionData.phone !== undefined ||
    revisionData.phoneLabel !== undefined ||
    revisionData.phone2 !== undefined ||
    revisionData.phone2Label !== undefined ||
    revisionData.phone3 !== undefined ||
    revisionData.phone3Label !== undefined;
  const normalizedPhoneFields = hasPhoneFieldUpdates
    ? normalizePlacePhoneFields({
        phone: revisionData.phone !== undefined ? revisionData.phone : revision.phone,
        phoneLabel:
          revisionData.phoneLabel !== undefined ? revisionData.phoneLabel : revision.phoneLabel,
        phone2: revisionData.phone2 !== undefined ? revisionData.phone2 : revision.phone2,
        phone2Label:
          revisionData.phone2Label !== undefined
            ? revisionData.phone2Label
            : revision.phone2Label,
        phone3: revisionData.phone3 !== undefined ? revisionData.phone3 : revision.phone3,
        phone3Label:
          revisionData.phone3Label !== undefined
            ? revisionData.phone3Label
            : revision.phone3Label,
      })
    : null;
  const normalizedFaqItems =
    revisionData.faqItems !== undefined ? normalizeFaqItems(revisionData.faqItems) : undefined;
  const normalizedAge = revisionData.agePolicy !== undefined || revisionData.ageTags !== undefined
    ? normalizeAgePolicy({
        agePolicy: revisionData.agePolicy ?? revision.agePolicy,
        ageTags: revisionData.ageTags ?? revision.ageTags,
      })
    : null;

  // Explicit whitelist: a Place payload also contains Google metadata and
  // server-owned fields that must never be passed through to Prisma.
  const allowedFields = [
    "title", "category", "shortDesc", "description", "googlePlaceId", "lat", "lng",
    "formattedAddr", "addressJson", "countryCode", "cityId", "locationSource",
    "customAddress", "districtAutoId", "districtManualId", "metroAutoId",
    "metroAutoDistanceM", "metroManualId", "metroManualDistanceM", "placeKind",
    "parentPlaceId", "unitLabel", "floor", "unit", "phone", "phoneLabel", "phone2",
    "phone2Label", "phone3", "phone3Label", "website", "reelsUrl", "ageTags",
    "agePolicy", "visitFormats", "activityTypes", "placeGroupId",
  ] as const satisfies readonly (keyof PlaceRevisionData)[];
  const validData: Record<string, unknown> = Object.fromEntries(allowedFields
    .filter(key => revisionData[key] !== undefined)
    .map(key => [key, revisionData[key]]));
  if (revisionData.addressJson === null) validData.addressJson = Prisma.DbNull;

  const validDataFiltered = {
    ...validData,
    ...(normalizedAge ? { agePolicy: normalizedAge.agePolicy, ageTags: normalizedAge.ageTags } : {}),
    ...(normalizedPhoneFields ?? {}),
    ...(normalizedFaqItems !== undefined
      ? { faqItems: normalizedFaqItems as unknown as Prisma.InputJsonValue, faqEdited: true }
      : {}),
  } as Prisma.PlaceRevisionUncheckedUpdateInput;

  if (revisionData.priceItems !== undefined) {
    const price = revisionData.priceItems === null ? null : PriceDataInputSchema.safeParse(revisionData.priceItems);
    if (price && !price.success) throw new PlaceRevisionValidationError("Проверьте цены места");
    validDataFiltered.priceItems = price ? price.data : Prisma.DbNull;
    validDataFiltered.priceEdited = true;
  }
  if (revisionData.instagramHandle !== undefined || revisionData.instagramUrl !== undefined) {
    const raw = revisionData.instagramHandle !== undefined ? revisionData.instagramHandle : revisionData.instagramUrl;
    if (raw != null && typeof raw !== "string") throw new PlaceRevisionValidationError("Проверьте ссылку Instagram");
    const handle = raw?.trim() ? normalizeInstagramUsername(raw) : null;
    if (raw?.trim() && !handle) throw new PlaceRevisionValidationError("Проверьте ссылку Instagram");
    validDataFiltered.instagramEdited = true;
    validDataFiltered.instagramHandle = handle;
    validDataFiltered.instagramUrl = handle ? `https://instagram.com/${handle}` : null;
  }

  // Legacy session-only payloads cannot safely describe a complete gallery.
  // Never replace a snapshot with only newly uploaded temporary rows.
  return prisma.$transaction(async tx => {
    const current = await tx.placeRevision.findUnique({ where: { id: revisionId } });
    if (!current || (current.status !== "DRAFT" && current.status !== "NEEDS_REVISION")) {
      throw new PlaceMediaSelectionError("Cannot edit revision");
    }
    if (revisionData.primaryCategoryId !== undefined || revisionData.subcategoryIds !== undefined) {
      // Older revisions have no category snapshot. Read the live values only for
      // partial category edits; full wizard submissions need no additional read.
      // Inside the serializable transaction, so the stored pair is one consistent taxonomy.
      const fallback = !current.categoryEdited &&
        (revisionData.primaryCategoryId === undefined || revisionData.subcategoryIds === undefined)
        ? await tx.place.findUniqueOrThrow({
            where: { id: current.placeId },
            select: { primaryCategoryId: true, subcategories: {
              orderBy: { position: "asc" }, select: { categoryId: true },
            } },
          })
        : null;
      const primaryCategoryId = revisionData.primaryCategoryId !== undefined
        ? revisionData.primaryCategoryId
        : fallback ? fallback.primaryCategoryId : current.primaryCategoryId;
      const subcategoryIds = revisionData.subcategoryIds !== undefined
        ? revisionData.subcategoryIds
        : fallback ? fallback.subcategories.map(item => item.categoryId) : current.subcategoryIds;
      if ((primaryCategoryId !== null && typeof primaryCategoryId !== "string") ||
          !Array.isArray(subcategoryIds) || subcategoryIds.some(id => typeof id !== "string") ||
          subcategoryIds.length > 3 || (!primaryCategoryId && subcategoryIds.length > 0)) {
        throw new PlaceRevisionValidationError("Проверьте выбранные категории места");
      }
      const validation = await validatePlaceCategoriesDraft({ primaryCategoryId, subcategoryIds }, tx);
      if (!validation.valid) throw new PlaceRevisionValidationError(validation.error ?? "Проверьте категории места");
      validDataFiltered.primaryCategoryId = primaryCategoryId || null;
      validDataFiltered.subcategoryIds = subcategoryIds;
      validDataFiltered.categoryEdited = true;
    }
    if (mediaSelection !== undefined) {
      validDataFiltered.logoImageId = await applyPlaceMediaSelection(
        tx, { placeId: current.placeId, revisionId }, mediaSelection, user.id, wizardSessionId,
      );
    } else {
      // Ignore client logo ids outside the validated selection; never attach
      // an unspecified session's files.
      const logo = await tx.placeRevisionImage.findFirst({ where: { revisionId, kind: "LOGO" }, orderBy: { sortOrder: "asc" } });
      validDataFiltered.logoImageId = logo?.id ?? null;
      if (wizardSessionId && await tx.tempMedia.count({
        where: { ownerUserId: user.id, wizardSessionId, status: "TEMP", kind: { in: ["PLACE_LOGO", "PLACE_GALLERY"] } },
      })) throw new PlaceMediaSelectionError("Сохраните выбранные фотографии после обновления страницы");
    }
    return tx.placeRevision.update({
      where: { id: revisionId },
      data: validDataFiltered,
      include: { images: { orderBy: { sortOrder: "asc" } } },
    });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

/**
 * Submit revision for moderation
 * Changes status from DRAFT or NEEDS_REVISION to PENDING
 * Automatically links to active improvement requests if any exist
 */
export async function submitPlaceRevisionForModeration(
  revisionId: string,
  user: { id: string; role: Role },
  wizardSessionId?: string
) {
  // Get revision with ownership check; images loaded here to enable fingerprint guard below.
  const revision = await prisma.placeRevision.findUnique({
    where: { id: revisionId },
    include: {
      place: {
        select: {
          id: true,
          createdByUserId: true,
          ownerBusinessId: true,
        },
      },
      images: {
        orderBy: { sortOrder: "asc" },
      },
    },
  });

  if (!revision) {
    throw new Error("Revision not found");
  }

  const canManage = await canManagePlaceAsync(user, revision.place);
  if (!canManage) {
    throw new Error("Unauthorized: not place owner");
  }

  if (revision.status !== "DRAFT" && revision.status !== "NEEDS_REVISION") {
    throw new Error(
      `Cannot submit revision from status: ${revision.status}`
    );
  }

  if (revision.categoryEdited) {
    const validation = await validatePlaceCategories(revision);
    if (!validation.valid) throw new PlaceRevisionValidationError(validation.error ?? "Проверьте категории места");
  }

  // Check for THE active improvement request for this place (only one can exist)
  const activeImprovementRequest = await prisma.improvementRequest.findFirst({
    where: {
      entityType: "PLACE",
      entityId: revision.place.id,
      status: {
        in: ["OPEN", "IN_PROGRESS"],
      },
    },
    orderBy: {
      createdAt: "desc", // Safety: get most recent if legacy data has multiple
    },
  });

  // Media must already be saved through the explicit revision selection.
  if (wizardSessionId && await prisma.tempMedia.count({
    where: { ownerUserId: user.id, wizardSessionId, status: "TEMP", kind: { in: ["PLACE_LOGO", "PLACE_GALLERY"] } },
  })) throw new PlaceMediaSelectionError("Сначала сохраните выбранные фотографии");

  // Prepare update data
  const updateData: Prisma.PlaceRevisionUpdateInput = {
    status: "PENDING" as PlaceRevisionStatus,
    submittedAt: new Date(),
  };

  // If resubmitting after NEEDS_REVISION, set revisionResubmittedAt
  if (revision.status === "NEEDS_REVISION") {
    updateData.revisionResubmittedAt = new Date();
  }

  // Link to improvement request if one exists
  if (activeImprovementRequest) {
    updateData.improvementRequestId = activeImprovementRequest.id;
  }

  // Update revision and improvement request in a transaction
  return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    // Update revision
    const updatedRevision = await tx.placeRevision.update({
      where: { id: revisionId, status: { in: ["DRAFT", "NEEDS_REVISION"] }, updatedAt: revision.updatedAt },
      data: updateData,
      include: {
        images: {
          orderBy: { sortOrder: "asc" },
        },
      },
    });

    // Update improvement request status to IN_PROGRESS if linked
    if (activeImprovementRequest) {
      await tx.improvementRequest.update({
        where: { id: activeImprovementRequest.id },
        data: { status: "IN_PROGRESS" },
      });
    }

    return updatedRevision;
  });
}

/**
 * Approve revision
 * Copies revision data into Place and marks revision as APPROVED
 */
export async function approvePlaceRevision(
  revisionId: string,
  adminId: string,
  target: ModerationTarget = {}
) {
  // Get revision; place.images and place.openingHours loaded here to enable
  // fingerprint guards for both images (Phase 6F-2) and opening hours (Phase 6F-3).
  const revision = await prisma.placeRevision.findUnique({
    where: { id: revisionId },
    include: {
      place: {
        include: {
          subcategories: { orderBy: { position: "asc" }, select: { categoryId: true } },
          images: {
            orderBy: { sortOrder: "asc" },
          },
          openingHours: {
            include: {
              rules: {
                include: {
                  intervals: {
                    orderBy: { sortOrder: "asc" },
                  },
                },
              },
            },
          },
        },
      },
      images: {
        orderBy: { sortOrder: "asc" },
      },
      openingHours: {
        include: {
          rules: {
            include: {
              intervals: {
                orderBy: { sortOrder: "asc" },
              },
            },
          },
          exceptions: {
            include: {
              intervals: {
                orderBy: { sortOrder: "asc" },
              },
            },
          },
        },
      },
    },
  });

  assertModeratableRevision(revision, target);

  if (revision.categoryEdited) {
    const validation = await validatePlaceCategories(revision);
    if (!validation.valid) throw new PlaceRevisionValidationError(validation.error ?? "Проверьте категории места");
  }
  // Place URLs are city-scoped: a move needs a slug free in the new city and a
  // history row, so the old address keeps redirecting.
  const previousSlug = revision.place.slug;
  const cityChanged = revision.cityId !== null && revision.cityId !== revision.place.cityId;
  const slugInNewCity = cityChanged && previousSlug
    ? await ensureUniquePlaceSlug(previousSlug, revision.placeId, revision.cityId)
    : null;
  const normalizedPrice = revision.priceEdited ? normalizePublicationPrice({ priceItems: revision.priceItems }) : null;
  // The location source is included in full snapshots. Null googlePlaceId/customAddress
  // then means an explicit removal, not a request to resurrect the previous binding.
  const nextGooglePlaceId = revision.locationSource !== null
    ? revision.googlePlaceId
    : revision.googlePlaceId ?? revision.place.googlePlaceId;
  const nextFormattedAddr = revision.locationSource !== null
    ? revision.formattedAddr
    : revision.formattedAddr ?? revision.place.formattedAddr;
  const nextCustomAddress = revision.locationSource !== null
    ? revision.customAddress
    : revision.customAddress ?? revision.place.customAddress;
  const addressChanged = nextFormattedAddr !== revision.place.formattedAddr ||
    nextCustomAddress !== revision.place.customAddress;
  const readableAddress = pickReadableAddress(nextFormattedAddr, nextCustomAddress);
  const googleBindingChanged = nextGooglePlaceId !== revision.place.googlePlaceId;


  // Copy revision data to Place in a transaction.
  // Image handling runs BEFORE place.update so that approvedLogoImageId is resolved
  // in PlaceImage.id space before being written to place.logoImageId.
  //
  // Id-space note:
  //   Place.logoImageId          must reference a PlaceImage.id
  //   PlaceRevision.logoImageId  references a PlaceRevisionImage.id (after media upload)
  //                              or a PlaceImage.id (snapshot copy from place, no upload)
  // Approval must translate revision.logoImageId → the correct PlaceImage.id.
  await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    await claimPendingRevision(tx, revision, { status: "APPROVED" });
    if (slugInNewCity && previousSlug) {
      await tx.placeSlugHistory.createMany({
        data: [{ placeId: revision.placeId, slug: previousSlug, cityId: revision.place.cityId }],
        skipDuplicates: true,
      });
    }
    // ── Opening hours ───────────────────────────────────────────────────────────
    // Skip delete+create when revision opening hours are identical to current place
    // opening hours (fingerprint comparison in memory — no extra DB reads).
    // Exceptions are intentionally not copied from revision to place (pre-existing
    // behaviour) and are excluded from the fingerprint for that reason.
    let newOpeningHoursId = revision.place.openingHoursId;

    if (revision.openingHours) {
      const revisionOhFingerprint = computeOpeningHoursFingerprint(revision.openingHours);
      const placeOhFingerprint    = computeOpeningHoursFingerprint(revision.place.openingHours ?? null);

      if (revisionOhFingerprint !== placeOhFingerprint) {
        // Opening hours changed — replace the place's opening hours record.
        const openingHoursData = {
          mode: revision.openingHours.mode,
          timezone: revision.openingHours.timezone,
          note: revision.openingHours.note || undefined,
          rules: revision.openingHours.rules.map((rule: OpeningHoursRule & { intervals: OpeningHoursInterval[] }) => ({
            dayOfWeek: rule.dayOfWeek,
            isOpen: rule.isOpen,
            allDay: rule.allDay,
            intervals: rule.intervals.map((interval: OpeningHoursInterval) => ({
              startTime: interval.startTime,
              endTime: interval.endTime,
            })),
          })),
        };

        const createPayload = mapToCreatePayload(openingHoursData);

        if (revision.place.openingHoursId) {
          await tx.openingHours.delete({
            where: { id: revision.place.openingHoursId },
          });
        }

        const newOpeningHours = await tx.openingHours.create({
          data: createPayload,
        });

        newOpeningHoursId = newOpeningHours.id;
      }
      // else: opening hours unchanged — keep revision.place.openingHoursId as-is.
    }

    // ── Images + logoImageId resolution ────────────────────────────────────────
    // Fingerprints are computed from pre-loaded in-memory data — no extra DB reads.
    const placeImageFingerprint    = computeRevisionImageFingerprint(revision.place.images);
    const revisionImageFingerprint = computeRevisionImageFingerprint(revision.images);
    const imagesChanged = placeImageFingerprint !== revisionImageFingerprint;

    // Resolve the PlaceImage.id to store in place.logoImageId.
    // revision.logoImageId may be a PlaceRevisionImage.id (after media upload) or a
    // PlaceImage.id (snapshot with no subsequent upload). Either way we must end up
    // with a valid PlaceImage.id — resolved by URL match against the live image set.
    let approvedLogoImageId: string | null;

    if (!imagesChanged) {
      // Existing PlaceImage rows are kept unchanged.
      // Find the logo by matching URL against the current place image set.
      const revLogoImg = revision.images.find((img) => img.kind === "LOGO");
      if (revLogoImg) {
        const placeLogoImg = revision.place.images.find(
          (img) => img.kind === "LOGO" && img.url === revLogoImg.url
        );
        // Fall back to existing place.logoImageId if URL match fails (defensive).
        approvedLogoImageId = placeLogoImg?.id ?? revision.place.logoImageId;
      } else {
        // Revision carries no logo image — clear the logo on the place.
        approvedLogoImageId = null;
      }
    } else {
      // Images changed — delete old PlaceImages and create new ones.
      // LOGO is created individually (not via createMany) so its new PlaceImage.id
      // is available in memory without an extra findFirst round-trip.
      await tx.placeImage.deleteMany({ where: { placeId: revision.placeId } });

      const logoRevImg     = revision.images.find((img: PlaceRevisionImage) => img.kind === "LOGO");
      const galleryRevImgs = revision.images.filter((img: PlaceRevisionImage) => img.kind !== "LOGO");

      let newLogoPlaceImg: { id: string } | null = null;
      if (logoRevImg) {
        newLogoPlaceImg = await tx.placeImage.create({
          data: {
            placeId: revision.placeId,
            kind: logoRevImg.kind,
            url: logoRevImg.url,
            width: logoRevImg.width,
            height: logoRevImg.height,
            blurhash: logoRevImg.blurhash,
            sortOrder: logoRevImg.sortOrder,
          },
          select: { id: true },
        });
      }

      if (galleryRevImgs.length > 0) {
        await tx.placeImage.createMany({
          data: galleryRevImgs.map((img: PlaceRevisionImage) => ({
            placeId: revision.placeId,
            kind: img.kind,
            url: img.url,
            width: img.width,
            height: img.height,
            blurhash: img.blurhash,
            sortOrder: img.sortOrder,
          })),
        });
      }

      approvedLogoImageId = newLogoPlaceImg?.id ?? null;
    }

    // ── Place scalar fields ─────────────────────────────────────────────────────
    await tx.place.update({
      where: { id: revision.placeId },
      data: {
        title: revision.title ?? revision.place.title,
        category: revision.category ?? revision.place.category,
        ...(revision.categoryEdited ? { primaryCategoryId: revision.primaryCategoryId } : {}),
        ...(normalizedPrice ? {
          priceItems: revision.priceItems ?? Prisma.DbNull,
          priceFrom: normalizedPrice.min,
          priceTo: normalizedPrice.max,
          priceMode: normalizedPrice.mode,
          currency: "BYN",
        } : {}),
        ...(revision.faqEdited ? { faqItems: revision.faqItems ?? Prisma.DbNull } : {}),
        shortDesc: revision.shortDesc ?? revision.place.shortDesc,
        // The revision is a full snapshot, so null here means the owner cleared it.
        description: revision.description,
        // approvedLogoImageId is a PlaceImage.id resolved above — never a PlaceRevisionImage.id.
        logoImageId: approvedLogoImageId,
        googlePlaceId: nextGooglePlaceId,
        ...(googleBindingChanged ? {
          googleRating: null,
          googleUserRatingsTotal: null,
          googleReviewsJson: Prisma.DbNull,
          googleReviewsSyncedAt: null,
          googleMapsUri: null,
        } : {}),
        lat: revision.lat ?? revision.place.lat,
        lng: revision.lng ?? revision.place.lng,
        formattedAddr: nextFormattedAddr,
        ...(addressChanged ? {
          shortAddress: deriveShortAddress(readableAddress),
          displayAddress: readableAddress,
        } : {}),
        addressJson: (revision.locationSource !== null
          ? revision.addressJson
          : revision.addressJson ?? revision.place.addressJson) ?? Prisma.DbNull,
        countryCode: revision.countryCode ?? revision.place.countryCode,
        cityId: revision.cityId ?? revision.place.cityId,
        ...(slugInNewCity && slugInNewCity !== previousSlug ? { slug: slugInNewCity, slugUpdatedAt: new Date() } : {}),
        locationSource: revision.locationSource ?? revision.place.locationSource,
        customAddress: nextCustomAddress,
        districtAutoId: revision.districtAutoId ?? revision.place.districtAutoId,
        districtManualId: revision.districtManualId ?? revision.place.districtManualId,
        metroAutoId: revision.metroAutoId ?? revision.place.metroAutoId,
        metroAutoDistanceM: revision.metroAutoDistanceM ?? revision.place.metroAutoDistanceM,
        metroManualId: revision.metroManualId ?? revision.place.metroManualId,
        metroManualDistanceM: revision.metroManualDistanceM ?? revision.place.metroManualDistanceM,
        placeKind: revision.placeKind ?? revision.place.placeKind,
        parentPlaceId: revision.parentPlaceId ?? revision.place.parentPlaceId,
        unitLabel: revision.unitLabel,
        floor: revision.floor,
        unit: revision.unit,
        phone: revision.phone,
        phoneLabel: revision.phone ? revision.phoneLabel : null,
        phone2: revision.phone2,
        phone2Label: revision.phone2 ? revision.phone2Label : null,
        phone3: revision.phone3,
        phone3Label: revision.phone3 ? revision.phone3Label : null,
        // Snapshot always carries the site, so null here is an explicit removal.
        website: revision.website,
        instagramHandle: revision.instagramEdited ? revision.instagramHandle : revision.instagramHandle ?? revision.place.instagramHandle,
        instagramUrl: revision.instagramEdited ? revision.instagramUrl : revision.instagramUrl ?? revision.place.instagramUrl,
        reelsUrl: revision.reelsUrl,
        ageTags: revision.ageTags,
        agePolicy: revision.agePolicy,
        visitFormats: revision.visitFormats,
        activityTypes: revision.activityTypes,
        placeGroupId: revision.placeGroupId ?? revision.place.placeGroupId,
        openingHoursId: newOpeningHoursId,
      },
    });

    if (revision.categoryEdited) {
      const existingIds = revision.place.subcategories.map(item => item.categoryId);
      if (existingIds.length !== revision.subcategoryIds.length ||
          existingIds.some((id, i) => id !== revision.subcategoryIds[i])) {
        await tx.placeSubcategory.deleteMany({ where: { placeId: revision.placeId } });
        if (revision.subcategoryIds.length) {
          await tx.placeSubcategory.createMany({ data: revision.subcategoryIds.map((categoryId, position) => ({
            placeId: revision.placeId, categoryId, position,
          })) });
        }
      }
    }

    // ── Revision status + audit log ────────────────────────────────────────────
    await tx.placeRevision.update({
      where: { id: revisionId },
      data: {
        status: "APPROVED",
        reviewedAt: new Date(),
        reviewedByUserId: adminId,
      },
    });

    await tx.moderationLog.create({
      data: {
        entityType: "PLACE",
        entityId: revision.placeId,
        action: "APPROVE",
        message: "Place revision approved",
        reviewedByUserId: adminId,
      },
    });
  }).catch((error: unknown) => {
    // Another place took the address in the new city between the check and the write.
    if (slugInNewCity && error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002" && String(error.meta?.target).includes("slug")) {
      throw new PlaceRevisionModerationError("CONFLICT", "Адрес страницы в новом городе только что заняли. Повторите одобрение.");
    }
    throw error;
  });

  try {
    await syncPlaceMediaUsage(revision.placeId);
    await prisma.mediaUsage.deleteMany({ where: { entityType: "OTHER", entityId: revisionId, field: "place-revision" } });
  } catch (error) { console.error("Place media usage sync failed", error); }

  if (cityChanged) {
    try {
      await syncPlaceCanonical(revision.placeId);
      // Offer URLs take the city from the Place, so they moved with it.
      const offers = await prisma.offer.findMany({ where: { placeId: revision.placeId }, select: { id: true } });
      for (const offer of offers) await syncOfferCanonical(offer.id);
    } catch (error) { console.error("Place canonical sync failed", error); }
  }

  // Create notification (outside transaction for resilience)
  try {
    if (revision.place.ownerBusinessId) {
      await notifyPlaceUpdateApproved(
        revision.placeId,
        revision.title ?? revision.place.title,
        await businessOwnerUserId(revision.place.ownerBusinessId)
      );
    }
  } catch (notificationError) {
    console.error("Failed to create notification:", notificationError);
    // Don't fail the approval if notification fails
  }

  // Auto-resolve improvement request if this revision was linked to one
  if (revision.improvementRequestId) {
    try {
      const { resolveImprovementRequest } = await import("./improvementRequest.service");
      await resolveImprovementRequest(revision.improvementRequestId, revisionId);
      console.log(`[PlaceRevision] Auto-resolved improvement request: ${revision.improvementRequestId}`);
    } catch (improvementError) {
      console.error("Failed to auto-resolve improvement request:", improvementError);
      // Don't fail the approval if improvement request resolution fails
    }
  }
}

/**
 * Request changes for revision
 * Changes status from PENDING to NEEDS_REVISION
 */
export async function requestPlaceRevisionChanges(
  revisionId: string,
  adminId: string,
  comment: string,
  target: ModerationTarget = {}
) {
  if (!comment || comment.trim().length === 0) {
    throw new Error("Comment is required when requesting changes");
  }

  // Get revision
  const revision = await prisma.placeRevision.findUnique({
    where: { id: revisionId },
  });

  assertModeratableRevision(revision, target);

  // Update revision
  await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    await claimPendingRevision(tx, revision, {
      status: "NEEDS_REVISION",
      moderatorComment: comment,
      reviewedAt: new Date(),
      reviewedByUserId: adminId,
      revisionRequestedAt: new Date(),
    });

    // Log moderation action
    await tx.moderationLog.create({
      data: {
        entityType: "PLACE",
        entityId: revision.placeId,
        action: "NEEDS_REVISION",
        message: comment,
        reviewedByUserId: adminId,
      },
    });
  });

  // Get Place for notification
  const place = await prisma.place.findUnique({
    where: { id: revision.placeId },
    select: {
      title: true,
      ownerBusinessId: true,
    },
  });



  // Create notification (outside transaction for resilience)
  if (place) {
    try {
      if (place.ownerBusinessId) {
        await notifyPlaceUpdateNeedsRevision(
          revision.placeId,
          revision.title ?? place.title,
          await businessOwnerUserId(place.ownerBusinessId),
          comment
        );
      }
    } catch (notificationError) {
      console.error("Failed to create notification:", notificationError);
      // Don't fail the moderation if notification fails
    }
  }
}

/**
 * Reject revision
 * Changes status from PENDING to REJECTED
 */
export async function rejectPlaceRevision(
  revisionId: string,
  adminId: string,
  comment: string,
  target: ModerationTarget = {}
) {
  if (!comment || comment.trim().length === 0) {
    throw new Error("Comment is required when rejecting revision");
  }

  // Get revision
  const revision = await prisma.placeRevision.findUnique({
    where: { id: revisionId },
  });

  assertModeratableRevision(revision, target);

  // Update revision
  await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    await claimPendingRevision(tx, revision, {
      status: "REJECTED",
      moderatorComment: comment,
      reviewedAt: new Date(),
      reviewedByUserId: adminId,
    });

    // Log moderation action
    await tx.moderationLog.create({
      data: {
        entityType: "PLACE",
        entityId: revision.placeId,
        action: "REJECT",
        message: comment,
        reviewedByUserId: adminId,
      },
    });
  });

  // Get Place for notification
  const place = await prisma.place.findUnique({
    where: { id: revision.placeId },
    select: {
      title: true,
      ownerBusinessId: true,
    },
  });

  try { await prisma.mediaUsage.deleteMany({ where: { entityType: "OTHER", entityId: revisionId, field: "place-revision" } }); }
  catch (error) { console.error("Place revision media cleanup failed", error); }

  // Create notification (outside transaction for resilience)
  if (place) {
    try {
      if (place.ownerBusinessId) {
        await notifyPlaceUpdateRejected(
          revision.placeId,
          revision.title ?? place.title,
          await businessOwnerUserId(place.ownerBusinessId),
          comment
        );
      }
    } catch (notificationError) {
      console.error("Failed to create notification:", notificationError);
      // Don't fail the moderation if notification fails
    }
  }
}

/**
 * Get expired revisions (NEEDS_REVISION for more than specified days)
 * Used for admin filtering and follow-up
 */
export async function getExpiredRevisions(daysOld = 30) {
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - daysOld);

  return prisma.placeRevision.findMany({
    where: {
      status: "NEEDS_REVISION",
      revisionRequestedAt: {
        lt: cutoffDate,
      },
    },
    include: {
      place: {
        select: {
          id: true,
          title: true,
          city: {
            select: {
              name: true,
            },
          },
          createdBy: {
            select: {
              id: true,
              email: true,
              business: {
                select: {
                  name: true,
                },
              },
            },
          },
        },
      },
    },
    orderBy: {
      revisionRequestedAt: "asc",
    },
  });
}

/**
 * Calculate days since revision was requested
 */
export function calculateDaysSinceRevisionRequest(revisionRequestedAt: Date): number {
  const now = new Date();
  const diffMs = now.getTime() - revisionRequestedAt.getTime();
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}
