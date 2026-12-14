import prisma from "@/lib/prisma";

const placeInclude = {
  images: {
    orderBy: { sortOrder: "asc" as const },
  },
  subcategories: {
    orderBy: { position: "asc" as const },
  },
  openingHours: {
    include: {
      rules: {
        include: {
          intervals: {
            orderBy: { sortOrder: "asc" as const },
          },
        },
      },
      exceptions: {
        include: {
          intervals: {
            orderBy: { sortOrder: "asc" as const },
          },
        },
      },
    },
  },
} as const;

const revisionLocationFields = [
  "googlePlaceId", "lat", "lng", "formattedAddr", "addressJson", "countryCode", "cityId",
  "customAddress", "districtAutoId", "districtManualId", "metroAutoId", "metroAutoDistanceM",
  "metroManualId", "metroManualDistanceM", "parentPlaceId", "unitLabel", "floor", "unit",
] as const;

export async function loadPlaceForWizard(placeId: string) {
  const place = await prisma.place.findUnique({
    where: { id: placeId },
    include: placeInclude,
  });

  if (!place) {
    return { place: null, placeForWizard: null, activeRevision: null };
  }

  let activeRevision = null;
  if (place.status === "PUBLISHED") {
    activeRevision = await prisma.placeRevision.findFirst({
      where: {
        placeId: place.id,
        status: {
          in: ["DRAFT", "PENDING", "NEEDS_REVISION"],
        },
      },
      include: {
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
  }

  const placeForWizard = activeRevision
    ? {
        ...place,
        title: activeRevision.title ?? place.title,
        category: activeRevision.category ?? place.category,
        description: activeRevision.description,
        shortDesc: activeRevision.shortDesc ?? place.shortDesc,
        ageTags: activeRevision.ageTags,
        agePolicy: activeRevision.agePolicy,
        visitFormats: activeRevision.visitFormats,
        activityTypes: activeRevision.activityTypes,
        // The wizard resubmits the whole form, so a live address shown here
        // would overwrite the proposed one on the next save.
        ...Object.fromEntries(revisionLocationFields.map(field => [field, activeRevision[field]])) as
          Pick<typeof activeRevision, (typeof revisionLocationFields)[number]>,
        locationSource: activeRevision.locationSource ?? place.locationSource,
        placeKind: activeRevision.placeKind ?? place.placeKind,
        ...(activeRevision.categoryEdited ? {
          primaryCategoryId: activeRevision.primaryCategoryId,
          subcategories: activeRevision.subcategoryIds.map((categoryId, position) => ({ placeId: place.id, categoryId, position })),
        } : {}),
        ...(activeRevision.priceEdited ? { priceItems: activeRevision.priceItems } : {}),
        ...(activeRevision.faqEdited ? { faqItems: activeRevision.faqItems } : {}),
        phone: activeRevision.phone,
        phoneLabel: activeRevision.phoneLabel,
        phone2: activeRevision.phone2,
        phone2Label: activeRevision.phone2Label,
        phone3: activeRevision.phone3,
        phone3Label: activeRevision.phone3Label,
        website: activeRevision.website,
        instagramHandle: activeRevision.instagramHandle,
        instagramUrl: activeRevision.instagramUrl,
        reelsUrl: activeRevision.reelsUrl,
        logoImageId: activeRevision.images.find((image) => image.kind === "LOGO")?.id ?? null,
        images: activeRevision.images,
        placeGroupId:
          activeRevision.placeGroupId !== undefined ? activeRevision.placeGroupId : place.placeGroupId,
        openingHours: activeRevision.openingHours || place.openingHours,
      }
    : place;

  return { place, placeForWizard, activeRevision };
}
