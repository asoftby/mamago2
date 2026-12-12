import { getPublicPublishedPlaceWhere } from "@/server/public/publicContentVisibility";
import { getCanonicalPublicAppUrl } from "@/lib/config/publicAppUrl";
import { notFound, permanentRedirect } from "next/navigation";
import prisma from "@/lib/prisma";
import { Metadata } from "next";
import { JsonLd } from "@/components/seo/JsonLd";
import { getPlaceDisplayTitle } from "@/lib/placeDisplayTitle";
import { findPlaceBySlug, findPlaceBySlugInCity } from "@/lib/slug/placeSlugService";
import { findCityBySlug } from "@/server/geo/findCityBySlug";
import { formatMarketplaceHeroAddress } from "@/lib/placeLocationString";
import { formatAgeTagsCompact } from "@/lib/config/ages";
import { isPlacePubliclyVisible } from "@/lib/plan/publicVisibility";
import { buildBreadcrumbJsonLd } from "@/lib/seo/schema/buildBreadcrumbJsonLd";
import { buildFaqJsonLd } from "@/lib/seo/schema/buildFaqJsonLd";
import { buildPlaceJsonLd } from "@/lib/seo/schema/buildPlaceJsonLd";
import { AnalyticsDetailBeacon } from "@/components/analytics/AnalyticsDetailBeacon";
import { buildOgMeta } from "@/lib/seo/buildOgMeta";
import { resolvePlaceCanonicalUrl } from "@/lib/seo/resolvePlaceCanonicalUrl";
import { buildCityPublicPath } from "@/lib/routing/cityPaths";
import { MarketplacePlacePage } from "@/components/place/marketplace";
import { getCurrentUser } from "@/lib/auth/server";
import { canEditPlace } from "@/lib/permissions/placeEditPermissions";
import { resolveInstagramProfileHref } from "@/lib/instagram/extractUsername";
import { buildPublicWorkingHoursText } from "@/server/services/openingHours/openingHours.publicSummary";
import { getOpeningStatus } from "@/server/services/openingHours/openingHours.service";
import type { OpeningHoursWithRelations } from "@/server/services/openingHours/openingHours.types";
import { resolvePlaceLogoImage } from "@/lib/place/resolvePlaceLogoImage";
import { resolvePlaceLogoUrlFromDb } from "@/lib/place/resolvePlaceLogoUrlFromDb";
import { mapPlacePageMedia } from "@/lib/media/mapPlacePageMedia";
import { fetchReelsThumbnail } from "@/lib/instagram/fetchReelsThumbnail";
import { tryResolvePublicationForCta } from "@/server/services/direct/directThread.service";
import { PublicationType } from "@prisma/client";
import { parsePriceData } from "@/lib/priceItems";
import { getNormalizedPlacePhones } from "@/lib/place/placePhones";
import {
  isGoogleReviewsEnabled,
  readGoogleReviewsPayload,
} from "@/lib/place/googleReviewsMeta";
import {
  loadUpcomingPlaceEvents,
  mapUpcomingPlaceEventsToActivityMocks,
} from "@/lib/place/loadUpcomingPlaceEvents";
import { normalizeFaqItems } from "@/lib/faq/faqItems";
import type { StoredGoogleReview } from "@/types/google-places";
import { resolveCanonicalCta } from "@/lib/cta-platform";
import { createPlaceDetailPerf } from "@/server/place/placeDetailPerf";
import { loadPlaceReputationOverview } from "@/server/services/feedback/placeReputation.service";
import { loadLiveGooglePlaceReputation } from "@/server/services/feedback/googlePlaceReputation.service";
import type { PlaceReputationOverview } from "@/lib/feedback/placeReputation";

/**
 * `/{city}/places/{slug}` — the canonical Place detail page.
 *
 * `Place.slug` is only unique per-city (`@@unique([cityId, slug])`), so
 * this route resolves the place through `findPlaceBySlugInCity()`
 * (city-scoped) rather than the global `findPlaceBySlug()` — closing the
 * cross-city collision risk the pre-city-scoped `/places/{slug}` canonical
 * had (see `docs/migration/seo/final-url-architecture-2026-08-15.md` §2,
 * BACKLOG-115). The global lookup is still used, but only as a
 * city-correcting redirect when a slug exists under a *different* city
 * than the one requested — it never renders content for a mismatched city.
 */
interface PlacePageProps {
  params: Promise<{ city: string; slug: string }>;
}

export async function generateMetadata({ params }: PlacePageProps): Promise<Metadata> {
  const { city: citySlug, slug } = await params;

  const city = await findCityBySlug(citySlug, { select: { id: true, slug: true } });
  if (!city) {
    notFound();
  }

  const isLegacyId = slug.length > 20 && !slug.includes("-");

  let place: {
    id: string;
    title: string;
    shortDesc: string;
    seoTitle: string | null;
    seoDescription: string | null;
    seoOgImage: string | null;
    seoCanonicalUrl: string | null;
    formattedAddr: string | null;
    customAddress: string | null;
    cityId: string | null;
    status: string;
    archivedAt: Date | null;
    slug: string | null;
    logoImageId: string | null;
    images: { id: string; url: string; kind: string; sortOrder: number }[];
    ownerBusiness: { operationalStatus: string } | null;
  } | null;

  if (isLegacyId) {
    place = await prisma.place.findUnique({
      where: { id: slug },
      select: {
        id: true,
        title: true,
        shortDesc: true,
        seoTitle: true,
        seoDescription: true,
        seoOgImage: true,
        seoCanonicalUrl: true,
        formattedAddr: true,
        customAddress: true,
        cityId: true,
        status: true,
        archivedAt: true,
        slug: true,
        logoImageId: true,
        images: {
          select: { id: true, url: true, kind: true, sortOrder: true },
          orderBy: [{ kind: "asc" }, { sortOrder: "asc" }],
          take: 24,
        },
        ownerBusiness: {
          select: {
            operationalStatus: true,
          },
        },
      },
    });
    if (!place || place.cityId !== city.id) {
      notFound();
    }
  } else {
    const slugResult = await findPlaceBySlugInCity(city.id, slug);
    if (!slugResult) {
      notFound();
    }
    place = await prisma.place.findUnique({
      where: { id: slugResult.placeId },
      select: {
        id: true,
        title: true,
        shortDesc: true,
        seoTitle: true,
        seoDescription: true,
        seoOgImage: true,
        seoCanonicalUrl: true,
        formattedAddr: true,
        customAddress: true,
        cityId: true,
        status: true,
        archivedAt: true,
        slug: true,
        logoImageId: true,
        images: {
          select: { id: true, url: true, kind: true, sortOrder: true },
          orderBy: [{ kind: "asc" }, { sortOrder: "asc" }],
          take: 24,
        },
        ownerBusiness: {
          select: {
            operationalStatus: true,
          },
        },
      },
    });
    if (!place) {
      notFound();
    }
  }

  if (!isPlacePubliclyVisible({
    status: place.status,
    archivedAt: place.archivedAt,
    owner: place.ownerBusiness ? { business: place.ownerBusiness } : null,
  })) {
    notFound();
  }

  // Get display title with duplicate check
  const displayTitle = await getPlaceDisplayTitle(prisma, {
    id: place.id,
    title: place.title,
    formattedAddr: place.formattedAddr,
    customAddress: place.customAddress,
    shortAddress: null,
    cityId: place.cityId,
  });

  const publicBase = getCanonicalPublicAppUrl();
  const logoForMeta = resolvePlaceLogoImage(place.images, place.logoImageId);
  const coverImage =
    place.seoOgImage?.trim() ||
    place.images.find((i) => i.kind === "GALLERY")?.url ||
    logoForMeta?.url ||
    place.images[0]?.url;

  const canonical = resolvePlaceCanonicalUrl({
    seoCanonicalUrl: place.seoCanonicalUrl,
    citySlug: city.slug,
    slug: place.slug,
    id: place.id,
    publicBase,
  });

  return {
    ...buildOgMeta({
      title: place.seoTitle?.trim() || displayTitle,
      description: place.seoDescription?.trim() || place.shortDesc,
      image: coverImage,
      url: canonical,
    }),
    alternates: { canonical },
  };
}

export default async function PlacePage({ params }: PlacePageProps) {
  const perf = createPlaceDetailPerf("page");
  const { city: citySlug, slug } = await params;

  const city = await findCityBySlug(citySlug, { select: { id: true, slug: true } });
  if (!city) notFound();

  // Check if it's a legacy ID (cuid format - long string without hyphens in middle)
  const isLegacyId = slug.length > 20 && !slug.includes("-");

  let placeId: string;

  if (isLegacyId) {
    // Legacy ID - find by id and redirect to the canonical slug URL, under
    // the place's own city (never assume it matches the URL's city).
    const legacyPlace = await prisma.place.findFirst({
      where: { id: slug, ...getPublicPublishedPlaceWhere() },
      select: { id: true, slug: true, cityId: true, city: { select: { slug: true } } },
    });

    if (!legacyPlace) notFound();

    placeId = legacyPlace.id;
    if (legacyPlace.slug && legacyPlace.city?.slug) {
      permanentRedirect(buildCityPublicPath({ citySlug: legacyPlace.city.slug, type: "place", slug: legacyPlace.slug }));
    }
    // No city on this legacy Place — cannot build a city-scoped canonical.
    // Fall through and let the "wrong/no city" cityId check below 404, so
    // this doesn't silently render under an arbitrary city segment.
    if (legacyPlace.cityId !== city.id) notFound();
  } else {
    // City-scoped lookup first — the collision-safe path (BACKLOG-115).
    const slugResult = await findPlaceBySlugInCity(city.id, slug);

    if (slugResult) {
      placeId = slugResult.placeId;
      if (slugResult.isRedirect) {
        const currentPlace = await prisma.place.findFirst({ where: { id: placeId, ...getPublicPublishedPlaceWhere() }, select: { slug: true } });
        if (!currentPlace?.slug) notFound();
        permanentRedirect(buildCityPublicPath({ citySlug: city.slug, type: "place", slug: currentPlace.slug }));
      }
    } else {
      // Not found under this city — check whether the slug belongs to a
      // *different* city and redirect there instead of 404ing (e.g. a
      // wrong city segment in an old link). Never renders content here;
      // only ever a redirect or a genuine not-found.
      const globalResult = await findPlaceBySlug(slug);
      if (!globalResult) notFound();
      const otherPlace = await prisma.place.findFirst({
        where: { id: globalResult.placeId, ...getPublicPublishedPlaceWhere() },
        select: { slug: true, city: { select: { slug: true } } },
      });
      if (!otherPlace?.slug || !otherPlace.city?.slug) notFound();
      permanentRedirect(buildCityPublicPath({ citySlug: otherPlace.city.slug, type: "place", slug: otherPlace.slug }));
    }
  }
  perf.mark("resolve");

  // Fetch full place data
  const place = await prisma.place.findUnique({
    where: { id: placeId },
    include: {
      images: {
        orderBy: { sortOrder: "asc" },
      },
      city: {
        select: {
          name: true,
          slug: true,
        },
      },
      districtAuto: {
        select: {
          name: true,
        },
      },
      districtManual: {
        select: {
          name: true,
        },
      },
      metroAuto: {
        select: {
          name: true,
        },
      },
      metroManual: {
        select: {
          name: true,
        },
      },
      openingHours: {
        include: {
          rules: {
            include: {
              intervals: { orderBy: { sortOrder: "asc" } },
            },
          },
          exceptions: {
            include: {
              intervals: { orderBy: { sortOrder: "asc" } },
            },
          },
        },
      },
      primaryCategory: {
        select: {
          nameRu: true,
        },
      },
      ownerBusiness: {
        select: {
          operationalStatus: true,
          ownerUserId: true,
          members: {
            where: {
              isActive: true,
            },
            select: {
              userId: true,
            },
          },
        },
      },
    },
  });

  if (!place) {
    notFound();
  }

  // Only show published places
  if (place.status !== "PUBLISHED") {
    notFound();
  }

  if (!isPlacePubliclyVisible({
    status: place.status,
    archivedAt: place.archivedAt,
    owner: place.ownerBusiness ? { business: place.ownerBusiness } : null,
  })) {
    notFound();
  }
  perf.mark("placeCore");

  const relatedPlacesRaw = place.placeGroupId
    ? await prisma.place.findMany({
        where: {
          placeGroupId: place.placeGroupId,
          id: { not: place.id },
          status: "PUBLISHED",
          archivedAt: null,
        },
        select: {
          id: true,
          slug: true,
          title: true,
          category: true,
          logoImageId: true,
          shortAddress: true,
          formattedAddr: true,
          customAddress: true,
          city: {
            select: {
              name: true,
              slug: true,
            },
          },
          primaryCategory: {
            select: {
              nameRu: true,
            },
          },
          districtAuto: {
            select: {
              name: true,
            },
          },
          districtManual: {
            select: {
              name: true,
            },
          },
          metroAuto: {
            select: {
              name: true,
            },
          },
          metroManual: {
            select: {
              name: true,
            },
          },
          ownerBusiness: {
            select: {
              operationalStatus: true,
            },
          },
          images: {
            select: {
              id: true,
              url: true,
              kind: true,
              sortOrder: true,
            },
            orderBy: {
              sortOrder: "asc",
            },
            take: 8,
          },
        },
        orderBy: {
          createdAt: "asc",
        },
        take: 12,
      })
    : [];

  const relatedPlaces = relatedPlacesRaw
    .filter((relatedPlace) =>
      isPlacePubliclyVisible({
        status: "PUBLISHED",
        archivedAt: null,
        owner: relatedPlace.ownerBusiness
          ? { business: relatedPlace.ownerBusiness }
          : null,
      }),
    )
    // A related Place (same placeGroupId, e.g. a chain's other branches) is
    // not guaranteed to be in the same city — link to its own city, and
    // drop it entirely if it somehow has none (can't build a valid href).
    .filter((relatedPlace) => Boolean(relatedPlace.city?.slug))
    .map((relatedPlace) => ({
      id: relatedPlace.id,
      title: relatedPlace.title,
      href: buildCityPublicPath({ citySlug: relatedPlace.city!.slug, type: "place", slug: relatedPlace.slug || relatedPlace.id }),
      category:
        relatedPlace.primaryCategory?.nameRu?.trim() ||
        relatedPlace.category?.trim() ||
        undefined,
      logoUrl: resolvePlaceLogoImage(relatedPlace.images, relatedPlace.logoImageId)?.url,
      district:
        relatedPlace.districtManual?.name || relatedPlace.districtAuto?.name || undefined,
      metro: relatedPlace.metroManual?.name || relatedPlace.metroAuto?.name || undefined,
    }));
  perf.mark("relatedPlaces");

  // Get display title with duplicate check
  const displayTitle = await getPlaceDisplayTitle(prisma, {
    id: place.id,
    title: place.title,
    formattedAddr: place.formattedAddr,
    customAddress: place.customAddress,
    shortAddress: null,
    cityId: place.cityId,
  });
  perf.mark("displayTitle");

  const googleReviewsEnabled = isGoogleReviewsEnabled(
    place.googlePlaceId,
    place.googleReviewsJson,
  );
  const googleReviewsPayload = readGoogleReviewsPayload(place.googleReviewsJson);
  const publicBase = getCanonicalPublicAppUrl();

  const logoImage = resolvePlaceLogoImage(place.images, place.logoImageId);
  const logoUrl = await resolvePlaceLogoUrlFromDb(place.images, place.logoImageId);
  const reelsThumbnailUrl = place.reelsUrl
    ? await fetchReelsThumbnail(place.reelsUrl)
    : null;
  const placeMedia = mapPlacePageMedia(place.images, {
    reelsUrl: place.reelsUrl,
    reelsThumbnailUrl,
    title: displayTitle,
  });
  perf.mark("media");

  const now = new Date();

  // Fetch upcoming public events for this place using the same visibility rules
  // as public feeds, including session-based fallback when nextOccurrenceAt is stale.
  const upcomingEvents = await loadUpcomingPlaceEvents({
    placeId: place.id,
    cityId: place.cityId,
    now,
    take: 10,
  });
  perf.mark("upcomingEvents");

  // Fetch active offers for this place
  const activeOffers = await prisma.offer.findMany({
    where: {
      placeId: place.id,
      status: "PUBLISHED",
      archivedAt: null,
    },
    select: {
      id: true,
      title: true,
      slug: true,
      description: true,
      priceFrom: true,
      coverImage: true,
      kind: true,
      campProgramType: true,
    },
    orderBy: { createdAt: "desc" },
    take: 10,
  });
  perf.mark("offers");

  // Fetch published reviews from PlaceReview
  const placeReviews = await prisma.placeReview.findMany({
    where: {
      placeId: place.id,
      status: "PUBLISHED",
    },
    select: {
      id: true,
      source: true,
      authorName: true,
      authorAvatarUrl: true,
      rating: true,
      text: true,
      publishedAt: true,
      relativeTimeDescription: true,
      ownerReplyText: true,
      ownerReplyAuthorName: true,
      ownerReplyCreatedAt: true,
    },
    orderBy: { publishedAt: "desc" },
    take: 20, // Показываем последние 20 отзывов
  });

  // Calculate average rating from PlaceReview
  const reviewStats = await prisma.placeReview.aggregate({
    where: {
      placeId: place.id,
      status: "PUBLISHED",
    },
    _avg: {
      rating: true,
    },
    _count: true,
  });
  perf.mark("reviews");

  const hasPersistedGoogleReviews = placeReviews.some((review) => review.source === "GOOGLE");
  const fallbackGoogleReviews = !hasPersistedGoogleReviews && googleReviewsEnabled
    ? mapStoredGoogleReviewsToPublicReviews(googleReviewsPayload?.reviews)
    : [];

  const combinedReviews = [...placeReviews, ...fallbackGoogleReviews].sort(
    (left, right) =>
      new Date(right.publishedAt).getTime() - new Date(left.publishedAt).getTime(),
  );

  const fallbackGoogleStats = getFallbackGoogleStats({
    placeGoogleRating: place.googleRating,
    placeGoogleUserRatingsTotal: place.googleUserRatingsTotal,
    googleReviews: fallbackGoogleReviews,
  });

  const averageRating = fallbackGoogleStats
    ? combineAverageRatings({
        primaryAverage: reviewStats._avg.rating,
        primaryCount: reviewStats._count,
        secondaryAverage: fallbackGoogleStats.averageRating,
        secondaryCount: fallbackGoogleStats.reviewCount,
      })
    : reviewStats._avg.rating || undefined;
  const totalReviewCount = reviewStats._count + (fallbackGoogleStats?.reviewCount ?? 0);

  // New source-separated overview. Only query new tables after the foundation
  // migration has been reviewed and the rollout flag is enabled.
  let reputation: PlaceReputationOverview | undefined;
  if (process.env.FEEDBACK_PLACE_REPUTATION_ENABLED === "1") {
    try {
      // Google data is fetched fresh behind its own usage/billing flag.
      const liveGoogle = googleReviewsEnabled &&
        process.env.FEEDBACK_GOOGLE_LIVE_ENABLED === "1" &&
        place.googlePlaceId
          ? await loadLiveGooglePlaceReputation(place.googlePlaceId)
          : null;
      reputation = await loadPlaceReputationOverview({
        placeId: place.id,
        google: liveGoogle,
      });
    } catch (error) {
      console.error("[feedback] place reputation not ready; keeping legacy display", error);
    }
  }

  const currentUser = await getCurrentUser();
  const canShowPlaceEditor =
    currentUser != null &&
    (await canEditPlace(currentUser, {
      placeId: place.id,
      createdByUserId: place.createdByUserId,
      ownerBusinessId: place.ownerBusinessId,
      status: place.status,
    }));
  perf.mark("authPermissions");

  // `place.cityId` is already verified to equal `city.id` (or this render
  // was reached via a same-city lookup) — city.slug is the source of
  // truth, no "minsk" fallback needed.
  const placeCitySlug = city.slug;
  const placeCitySlugById = new Map(
    place.cityId ? [[place.cityId, placeCitySlug] as const] : [],
  );
  const eventActivities = mapUpcomingPlaceEventsToActivityMocks(upcomingEvents, {
    hubCityId: place.cityId ?? "",
    citySlugById: placeCitySlugById,
    currentUserId: currentUser?.id ?? null,
  });

  const formattedOffers = activeOffers.map((offer) => ({
    id: offer.id,
    title: offer.title,
    slug: offer.slug || offer.id,
    imageUrl: offer.coverImage || undefined,
    description: offer.description || undefined,
    price: offer.priceFrom || undefined,
    kind: offer.kind,
    campProgramType: offer.campProgramType,
  }));

  // Get district and metro names
  const districtName = place.districtManual?.name || place.districtAuto?.name;
  const metroName = place.metroManual?.name || place.metroAuto?.name;

  const categoryLabel =
    place.primaryCategory?.nameRu?.trim() || place.category?.trim() || undefined;

  const heroAddressRaw =
    place.formattedAddr?.trim() || place.customAddress?.trim() || "";
  const resolvedInstagramUrl =
    resolveInstagramProfileHref(place.instagramUrl, place.instagramHandle) || undefined;
  const marketplaceAddress =
    formatMarketplaceHeroAddress({
      city: place.city,
      shortAddress: place.shortAddress,
      formattedAddr: place.formattedAddr,
      customAddress: place.customAddress,
      floor: place.floor,
      unit: place.unit,
      unitLabel: place.unitLabel,
    }) || undefined;
  const placePhones = getNormalizedPlacePhones(place);

  const mapsOpenUrl = buildGoogleMapsPlaceUrl(place.lat, place.lng, heroAddressRaw);
  const mapsDirectionsUrl = buildGoogleMapsDirectionsUrl(
    place.lat,
    place.lng,
    heroAddressRaw,
  );

  let openingHoursResolved = place.openingHours as OpeningHoursWithRelations | null | undefined;
  if (!openingHoursResolved && place.openingHoursId) {
    openingHoursResolved = await prisma.openingHours.findUnique({
      where: { id: place.openingHoursId },
      include: {
        rules: {
          include: {
            intervals: { orderBy: { sortOrder: "asc" } },
          },
        },
        exceptions: {
          include: {
            intervals: { orderBy: { sortOrder: "asc" } },
          },
        },
      },
    });
  }

  const workingHoursSummary = openingHoursResolved
    ? buildPublicWorkingHoursText(openingHoursResolved as OpeningHoursWithRelations, new Date())
    : undefined;

  let isOpenNow: boolean | undefined;
  let todayHoursText: string | undefined;
  let hoursStatusDetail: string | undefined;
  let hoursStatusShort: string | undefined;
  if (openingHoursResolved) {
    const openingStatus = getOpeningStatus(
      openingHoursResolved as OpeningHoursWithRelations,
      new Date(),
    );
    if (openingHoursResolved.mode !== "BY_APPOINTMENT") {
      isOpenNow = openingStatus.isOpen;
      hoursStatusDetail = openingStatus.statusDetail;
      hoursStatusShort = openingStatus.statusShort;
    }
    if (openingStatus.todayIntervals && openingStatus.todayIntervals.length > 0) {
      todayHoursText = openingStatus.todayIntervals.length === 1 && openingStatus.todayIntervals[0].startTime === "00:00" && openingStatus.todayIntervals[0].endTime === "24:00"
        ? "Круглосуточно"
        : openingStatus.todayIntervals
        .map((i) => `${i.startTime.slice(0, 5)} — ${i.endTime.slice(0, 5)}`)
        .join(", ");
    }
  }
  perf.mark("openingHours");

  const breadcrumbItems: Array<{ label: string; href?: string }> = [
    { label: "Главная", href: "/" },
    { label: place.city?.name ?? placeCitySlug, href: `/${placeCitySlug}` },
    { label: displayTitle },
  ];
  const canonicalPath = buildCityPublicPath({ citySlug: placeCitySlug, type: "place", slug: place.slug ?? place.id });
  const canonicalUrl = `${publicBase}${canonicalPath}`;
  const jsonLd =
    place.seoJsonLdOverride && typeof place.seoJsonLdOverride === "object"
      ? (place.seoJsonLdOverride as Record<string, unknown>)
      : buildPlaceJsonLd({
          canonicalUrl,
          name: displayTitle,
          description: place.description || place.shortDesc,
          image: logoUrl || placeMedia.posterUrl,
          address: marketplaceAddress,
          lat: place.lat,
          lng: place.lng,
          phone: place.phone,
          website: place.website,
          instagramUrl: resolvedInstagramUrl,
          rating: reputation ? undefined : averageRating,
          reviewCount: reputation ? undefined : totalReviewCount,

          publicBaseUrl: publicBase,
        });
  const breadcrumbJsonLd = buildBreadcrumbJsonLd(
    [
      { name: "Главная", path: "/" },
      { name: place.city?.name ?? placeCitySlug, path: `/${placeCitySlug}` },
      { name: displayTitle, path: canonicalPath },
    ],
    publicBase,
  );
  const faqItems = normalizeFaqItems(place.faqItems);
  const faqJsonLd = buildFaqJsonLd(faqItems);

  // Prepare place data for marketplace component
  const marketplacePlaceData = {
    id: place.id,
    title: displayTitle,
    slug: place.slug || place.id,
    shortDesc: place.shortDesc,
    description: place.description || place.shortDesc,
    logoUrl: logoUrl ?? logoImage?.url,
    rating: reputation ? undefined : averageRating,
    reviewCount: reputation ? undefined : totalReviewCount,
    googleRating: googleReviewsEnabled ? place.googleRating : null,
    googleReviewCount: googleReviewsEnabled ? place.googleUserRatingsTotal : null,
    googleMapsReviewsUrl: googleReviewsEnabled && place.googlePlaceId
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(displayTitle)}&query_place_id=${encodeURIComponent(place.googlePlaceId)}`
      : null,

    // Contact
    phones: placePhones,
    website: place.website || undefined,
    instagramUrl:
      resolvedInstagramUrl,

    // Location
    address: marketplaceAddress,
    city: place.city?.name,
    district: districtName || undefined,
    metro: metroName || undefined,
    latitude: place.lat || undefined,
    longitude: place.lng || undefined,
    categoryLabel,
    ageRange: formatAgeTagsCompact(place.ageTags),

    breadcrumbItems,
    mapsOpenUrl,
    mapsDirectionsUrl,
    workingHoursSummary,
    isOpenNow,
    todayHoursText,
    hoursStatusDetail,
    hoursStatusShort,
    fallbackUrl: `/${placeCitySlug}`,

    // Media
    media: placeMedia,

    priceData: parsePriceData(place.priceItems),
    faqItems,
    updatedAt: place.updatedAt,
    resolvedCta: resolveCanonicalCta({
      entityType: "PLACE",
      entity: {
        id: place.id,
        bookingEnabled: place.bookingEnabled,
        bookingPhone: place.bookingPhone,
        bookingNote: place.bookingNote,
        phone: place.phone,
        website: place.website,
      },
    }),
  };

  // Direct CTA — omitted when the place has no owning Business (rule 5).
  const directPublication = await tryResolvePublicationForCta({
    publicationType: PublicationType.PLACE,
    placeId: place.id,
  });
  const directCta = directPublication
    ? {
        placeId: place.id,
        publicationTitle: place.title,
        brandName: place.title,
      }
    : undefined;
  perf.mark("directCta");
  perf.log({
    citySlug: placeCitySlug,
    legacy: isLegacyId,
    hasReels: Boolean(place.reelsUrl),
    relatedCount: relatedPlaces.length,
    eventCount: upcomingEvents.length,
    offerCount: activeOffers.length,
    reviewCount: combinedReviews.length,
    authenticated: Boolean(currentUser),
    editable: canShowPlaceEditor,
  });

  return (
    <>
      <AnalyticsDetailBeacon
        entityType="PLACE"
        entityId={place.id}
        vertical="CITY"
        cityId={place.cityId}
      />
      <JsonLd
        data={[jsonLd, breadcrumbJsonLd, faqJsonLd].filter(Boolean) as Record<string, unknown>[]}
      />
      <MarketplacePlacePage
        place={marketplacePlaceData}
        eventActivities={eventActivities}
        citySlug={placeCitySlug}
        offers={formattedOffers}
        reviews={combinedReviews}
        reputation={reputation}
        showCrossSourceTotal={process.env.FEEDBACK_COMBINED_GOOGLE_TOTAL_ENABLED === "1"}
        ownerEditPlaceId={canShowPlaceEditor ? place.id : undefined}
        relatedPlaces={relatedPlaces}
        direct={directCta}
      />
    </>
  );
}

function mapStoredGoogleReviewsToPublicReviews(
  reviews: StoredGoogleReview[] | undefined,
) {
  if (!reviews || reviews.length === 0) {
    return [];
  }

  return reviews.map((review, index) => ({
    id: `google-json-${index}-${review.publishTime}`,
    source: "GOOGLE" as const,
    authorName: review.authorName,
    authorAvatarUrl: review.authorPhotoUri ?? null,
    rating: review.rating,
    text: review.originalText ?? review.text ?? null,
    publishedAt: review.publishTime,
    relativeTimeDescription: null,
    ownerReplyText: null,
    ownerReplyAuthorName: null,
    ownerReplyCreatedAt: null,
  }));
}

function getFallbackGoogleStats(input: {
  placeGoogleRating: number | null;
  placeGoogleUserRatingsTotal: number | null;
  googleReviews: Array<{ rating: number }> | undefined;
}): { averageRating: number; reviewCount: number } | null {
  if (
    input.placeGoogleRating != null &&
    input.placeGoogleUserRatingsTotal != null &&
    input.placeGoogleUserRatingsTotal > 0
  ) {
    return {
      averageRating: input.placeGoogleRating,
      reviewCount: input.placeGoogleUserRatingsTotal,
    };
  }

  if (!input.googleReviews || input.googleReviews.length === 0) {
    return null;
  }

  const reviewCount = input.googleReviews.length;
  const averageRating =
    input.googleReviews.reduce((sum, review) => sum + review.rating, 0) / reviewCount;

  return { averageRating, reviewCount };
}

function combineAverageRatings(input: {
  primaryAverage: number | null;
  primaryCount: number;
  secondaryAverage: number;
  secondaryCount: number;
}): number | undefined {
  const weightedPrimary = input.primaryAverage != null
    ? input.primaryAverage * input.primaryCount
    : 0;
  const totalCount = input.primaryCount + input.secondaryCount;

  if (totalCount === 0) {
    return undefined;
  }

  return (weightedPrimary + input.secondaryAverage * input.secondaryCount) / totalCount;
}

function buildGoogleMapsPlaceUrl(
  lat?: number | null,
  lng?: number | null,
  addressRaw?: string | null,
) {
  if (lat != null && lng != null) {
    return `https://maps.google.com/?q=${lat},${lng}`;
  }
  const a = addressRaw?.trim();
  if (a) return `https://maps.google.com/?q=${encodeURIComponent(a)}`;
  return undefined;
}

function buildGoogleMapsDirectionsUrl(
  lat?: number | null,
  lng?: number | null,
  addressRaw?: string | null,
) {
  if (lat != null && lng != null) {
    return `https://maps.google.com/maps?daddr=${lat},${lng}`;
  }
  const a = addressRaw?.trim();
  if (a) return `https://maps.google.com/maps?daddr=${encodeURIComponent(a)}`;
  return undefined;
}
