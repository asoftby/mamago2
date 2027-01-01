import { loadBookableOfferIds } from "@/server/offers/bookableOffers.service";
import { offerAccessTarget, offerOwnerBusinessId } from "@/lib/offers/offerOwner";
import { getCityDisplayName } from "@/lib/city/cityDisplayNames";
import { offerPublicCitySlug } from "@/lib/offers/offerPublicCity";
import { Suspense } from "react";
import { PublicEventReviews } from "@/components/event-page/PublicEventReviews";
import { getReleaseScopedPublicOfferWhere } from "@/server/public/publicContentVisibility";
import { getCanonicalPublicAppUrl } from "@/lib/config/publicAppUrl";
import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import prisma from "@/lib/prisma";
import { findOfferBySlug, findOfferBySlugInCity } from "@/lib/slug/offerSlugService";
import { findCityBySlug } from "@/server/geo/findCityBySlug";
import { buildOfferStructuredData } from "@/lib/seo/schema/buildOfferStructuredData";
import { buildBreadcrumbJsonLd } from "@/lib/seo/schema/buildBreadcrumbJsonLd";
import { buildFaqJsonLd } from "@/lib/seo/schema/buildFaqJsonLd";
import { JsonLd } from "@/components/seo/JsonLd";
import { wishlistEnabled } from "@/server/wishlist/wishlistPure";
import { AnalyticsDetailBeacon } from "@/components/analytics/AnalyticsDetailBeacon";
import { buildOgMeta } from "@/lib/seo/buildOgMeta";
import { getOfferPublicPath } from "@/lib/offers/offerPublicUrl";
import { formatPublicCardPrice } from "@/domain/pricing/publicCardPrice";
import { resolveOfferCanonicalUrl } from "@/lib/seo/resolveOfferCanonicalUrl";
import { getOfferPageData } from "@/lib/offer/offerPageData";
import { OfferPageView } from "@/components/offers";
import { getCurrentUser } from "@/lib/auth/server";
import { canShowOfferOwnerEditOnPublicPage } from "@/lib/permissions/offerEditPermissions";
import { resolveOfferStructuredDataType } from "@/lib/seo/schema/buildOfferJsonLd";
import { isOfferPubliclyVisible, isReleaseScopedOfferPubliclyVisible } from "@/lib/offers/offerVisibility";
import { isOfferTypeInPublicReleaseScope } from "@/lib/config/publicReleaseScope";
import { tryResolvePublicationForCta } from "@/server/services/direct/directThread.service";
import { PublicationType } from "@prisma/client";
import { offerIsClass } from "@/lib/offers/offerClassSchedule";
import { loadClassCard } from "@/server/offers/classCard.service";

/**
 * `/{city}/offers/{slug}` — the canonical Offer detail page.
 *
 * `{section}` is deliberately not part of this URL — it's a mutable
 * product taxonomy/filter concept (`getOfferPublicSection`), not the
 * Offer's permanent identity. See
 * `docs/migration/seo/final-url-architecture-2026-08-15.md` §3,
 * BACKLOG-116.
 *
 * `Offer.slug` is only unique per-city (`@@unique([cityId, slug])`), so
 * the primary lookup is city-scoped (`findOfferBySlugInCity`, filtered by
 * `Offer.cityId`). `Offer.cityId` is a snapshot field that isn't always
 * reliably populated for business-created Offers (BACKLOG-114) — when the
 * scoped lookup misses, this falls back to a global lookup to find the
 * Offer's actual city (via its Place, matching the rest of this codebase's
 * convention). If that actual city already matches the requested URL, the
 * page still renders (never redirects to the exact URL it's already on —
 * that would loop); it only redirects when the city truly differs.
 */
interface PageProps {
  params: Promise<{ city: string; slug: string }>;
  searchParams: Promise<{ mock?: string }>;
}

function parseRobots(s: string | null | undefined): Metadata["robots"] | undefined {
  const raw = (s ?? "").trim().toLowerCase();
  if (!raw) return undefined;
  const parts = raw.split(",").map((x) => x.trim());
  const index = parts.includes("noindex") ? false : parts.includes("index") ? true : undefined;
  const follow = parts.includes("nofollow") ? false : parts.includes("follow") ? true : undefined;
  return { index, follow };
}

const offerMetaSelect = {
  id: true,
  slug: true,
  title: true,
  description: true,
  seoTitle: true,
  seoDescription: true,
  seoCanonicalUrl: true,
  seoOgTitle: true,
  seoOgDescription: true,
  seoOgImage: true,
  seoRobots: true,
  coverImage: true,
  kind: true,
  campProgramType: true,
  productType: true,
  classFormat: true,
  status: true,
  archivedAt: true,
  ownerBusiness: { select: { operationalStatus: true } },
  place: {
    select: {
      title: true,
      status: true,
      archivedAt: true,
      ownerBusiness: { select: { operationalStatus: true } },
      city: { select: { slug: true } },
    },
  },
} as const;

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { city: citySlug, slug } = await params;

  const city = await findCityBySlug(citySlug, { select: { id: true, slug: true } });
  if (!city) notFound();

  const scoped = await findOfferBySlugInCity(city.id, slug);
  const resolved = scoped ?? (await findOfferBySlug(slug));
  if (!resolved) notFound();

  const offer = await prisma.offer.findUnique({ where: { id: resolved.offerId }, select: offerMetaSelect });
  if (!offer || !isOfferPubliclyVisible(offer)) {
    notFound();
  }

  const publicBase = getCanonicalPublicAppUrl();
  const title = offer.seoTitle?.trim() || offer.title;
  const description = offer.seoDescription?.trim() || offer.description || "";

  // Always resolve against the Offer's own city, never the URL's.
  // An online-only class opens in every city but has one canonical address.
  const actualCitySlug = offerPublicCitySlug(offer) || city.slug;
  const canonical = resolveOfferCanonicalUrl({
    seoCanonicalUrl: offer.seoCanonicalUrl,
    slug: offer.slug,
    citySlug: actualCitySlug,
    publicBase,
  });

  return {
    ...buildOgMeta({
      title,
      description,
      image: offer.seoOgImage?.trim() || offer.coverImage,
      url: canonical,
      robots: isOfferTypeInPublicReleaseScope(offer.productType)
        ? (parseRobots(offer.seoRobots) ?? { index: true, follow: true })
        : { index: false, follow: false },
    }),
    alternates: { canonical },
  };
}

export default async function CanonicalOfferPage({ params }: PageProps) {
  const { city: citySlug, slug } = await params;
  const city = await findCityBySlug(citySlug, { select: { id: true, slug: true } });
  if (!city) notFound();

  // City-scoped lookup first (BACKLOG-116) — falls back to a global
  // lookup only to find the offer's real city; see file doc comment for
  // why a city match there renders instead of redirecting.
  const scoped = await findOfferBySlugInCity(city.id, slug);
  const resolved = scoped ?? (await findOfferBySlug(slug));
  if (!resolved) notFound();

  const offer = await prisma.offer.findUnique({
    where: { id: resolved.offerId },
    select: {
      id: true,
      slug: true,
      title: true,
      description: true,
      priceFrom: true,
      priceText: true,
      coverImage: true,
      kind: true,
      campProgramType: true,
      seoJsonLdOverride: true,
      productType: true,
      classFormat: true,
      status: true,
      archivedAt: true,
      placeId: true,
      ownerBusinessId: true,
      ownerBusiness: { select: { operationalStatus: true } },
      place: {
        select: {
          id: true,
          title: true,
          slug: true,
          status: true,
          archivedAt: true,
          ownerBusiness: { select: { operationalStatus: true } },
          createdByUserId: true,
          ownerBusinessId: true,
          city: { select: { slug: true } },
        },
      },
    },
  });
  if (!offer || !isOfferPubliclyVisible(offer)) notFound();

  const user = await getCurrentUser();
  let canEditOffer = false;
  const accessTarget = offerAccessTarget(offer);
  if (user && accessTarget) {
    canEditOffer = await canShowOfferOwnerEditOnPublicPage(user, accessTarget);
  }

  // The Offer's own city — never the URL's. Falls back to the requested
  // city only if the offer truly has none resolvable (edge case).
  const actualCitySlug = offer.place?.city?.slug || city.slug;

  // Redirect only when the offer's real city differs from the URL's, or
  // the slug is a retired one — never when everything already matches
  // (that would loop, since `resolved` can come from the unscoped
  // fallback when `Offer.cityId` is stale/null but the URL city is
  // already correct).
  if (actualCitySlug !== city.slug || resolved.isRedirect) {
    permanentRedirect(getOfferPublicPath({ slug: offer.slug }, actualCitySlug));
  }

  const data = await getOfferPageData({ citySlug: actualCitySlug, slug: offer.slug ?? slug, offerId: offer.id });
  if (!data) notFound();

  // Only offers from the same verified owning business, never merely matching names.
  const ownerBusinessId = offerOwnerBusinessId(offer);
  const otherOffersRaw = ownerBusinessId
    ? await prisma.offer.findMany({
        where: {
          id: { not: offer.id },
          ...getReleaseScopedPublicOfferWhere(),
          status: "PUBLISHED",
          archivedAt: null,
          place: {
            ownerBusinessId,
            archivedAt: null,
            status: "PUBLISHED",
            ownerBusiness: { operationalStatus: "ACTIVE" },
          },
        },
        select: {
          id: true,
          title: true,
          slug: true,
          coverImage: true,
          priceFrom: true,
          priceTo: true,
          priceMode: true,
          currency: true,
          priceText: true,
          productType: true,
          status: true,
          archivedAt: true,
          place: {
            select: {
              status: true,
              archivedAt: true,
              ownerBusiness: { select: { operationalStatus: true } },
              city: { select: { slug: true } },
            },
          },
        },
        orderBy: { publishedAt: "desc" },
        take: 8,
      })
    : [];
  const bookableOtherIds = await loadBookableOfferIds(otherOffersRaw.map((candidate) => candidate.id));
  const otherOffers = otherOffersRaw
    .filter((candidate) => isReleaseScopedOfferPubliclyVisible(candidate) && candidate.slug && candidate.place?.city?.slug)
    .map((candidate) => ({
      id: candidate.id,
      ...(bookableOtherIds.has(candidate.id) ? {} : { cta: null }),
      title: candidate.title,
      href: getOfferPublicPath({ slug: candidate.slug! }, candidate.place!.city!.slug),
      image: candidate.coverImage,
      price: formatPublicCardPrice({
        priceMode: candidate.priceMode,
        priceFrom: candidate.priceFrom,
        priceTo: candidate.priceTo,
        currency: candidate.currency,
      }) ?? (candidate.priceMode === "UNKNOWN" ? candidate.priceText?.trim() ?? null : null),
    }));


  const publicBase = getCanonicalPublicAppUrl();
  const canonicalPath = getOfferPublicPath({ slug: offer.slug }, offerPublicCitySlug(offer) || actualCitySlug);
  const canonicalUrl = `${publicBase}${canonicalPath}`;

  // 1. Offer JSON-LD
  const offerJsonLd =
    offer.seoJsonLdOverride && typeof offer.seoJsonLdOverride === "object"
      ? (offer.seoJsonLdOverride as Record<string, unknown>)
      : buildOfferStructuredData({
          canonicalUrl,
          publicType: resolveOfferStructuredDataType(offer),
          title: offer.title,
          description: offer.description,
          image: offer.coverImage,
          price: offer.priceFrom,
          priceText: offer.priceText,
          priceCurrency: "BYN",
          place: offer.place
            ? {
                name: offer.place.title,
                slug: offer.place.slug,
                url: offer.place.slug && offer.place.city?.slug
                  ? `/${offer.place.city.slug}/places/${offer.place.slug}`
                  : undefined,
              }
            : null,
          publicBaseUrl: publicBase,
        });

  // 2. BreadcrumbList JSON-LD
  const breadcrumbJsonLd = buildBreadcrumbJsonLd(
    [
      { name: "Главная", path: "/" },
      { name: getCityDisplayName(actualCitySlug), path: `/${actualCitySlug}` },
      { name: "Предложения", path: `/${actualCitySlug}/offers` },
      { name: data.title, path: canonicalPath },
    ],
    publicBase,
  );

  // 3. VideoObject JSON-LD (если есть видео)
  const videoJsonLd = data.media.videoUrl ? {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    "name": data.media.videoLabel || data.title,
    "description": data.shortDescription || data.title,
    "thumbnailUrl": data.media.videoThumbnail || data.media.posterUrl,
    "contentUrl": data.media.videoUrl,
    "embedUrl": data.media.videoUrl,
  } : null;
  const faqJsonLd = buildFaqJsonLd(data.faqItems);

  // One extra query, class pages only.
  const classCard = offerIsClass(offer.productType) ? await loadClassCard(offer.id) : null;

  // Direct CTA — omitted when the offer has no resolvable owning Business (rule 5).
  const directPublication = await tryResolvePublicationForCta({
    publicationType: PublicationType.OFFER,
    offerId: offer.id,
  });
  const directCta = directPublication
    ? {
        offerId: offer.id,
        publicationTitle: data.title,
        brandName: offer.place?.title || directPublication.business.name,
      }
    : undefined;

  return (
    <>
      <AnalyticsDetailBeacon
        entityType="OFFER"
        entityId={data.id}
        vertical="CITY"
        citySlug={actualCitySlug}
      />
      <JsonLd
        data={
          [offerJsonLd, breadcrumbJsonLd, videoJsonLd, faqJsonLd].filter(Boolean) as Record<
            string,
            unknown
          >[]
        }
      />
      <OfferPageView
        presentation="public"
        publicReviews={<Suspense fallback={null}><PublicEventReviews eventId={offer.id} targetType="OFFER" /></Suspense>}
        data={data}
        canEditOffer={canEditOffer}
        direct={directCta}
        otherOffers={otherOffers}
        classCard={classCard}
        wishlistEnabled={wishlistEnabled()}
      />
    </>
  );
}
