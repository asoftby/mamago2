import { Suspense } from "react";
import { PublicEventReviews } from "@/components/event-page/PublicEventReviews";
import { getCanonicalPublicAppUrl } from "@/lib/config/publicAppUrl";
import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { EventPageView } from "@/components/event-page";
import { loadPublicActivityForCityPage } from "@/lib/event/loadPublicActivityForCityPage";
import { ActivityType, ContentStatus } from "@prisma/client";
import { canEditEventActivity } from "@/lib/permissions/eventEditPermissions";
import { buildEventPageDataFromPrismaActivity } from "@/lib/event/buildEventPageDataFromPrisma";
import { withEventPagePriceData } from "@/lib/event/withEventPagePriceData";
import { getCurrentUser } from "@/lib/auth/server";
import { editorEventEditHref } from "@/lib/content-editor/types";
import {
  buildEventJsonLd,
  eventJsonLdOverrideHasMissingStartDate,
  fillEventJsonLdOverrideAddress,
} from "@/lib/seo/schema/buildEventJsonLd";
import { buildBreadcrumbJsonLd } from "@/lib/seo/schema/buildBreadcrumbJsonLd";
import { buildFaqJsonLd } from "@/lib/seo/schema/buildFaqJsonLd";
import { JsonLd } from "@/components/seo/JsonLd";
import { AnalyticsDetailBeacon } from "@/components/analytics/AnalyticsDetailBeacon";
import { resolveCanonicalEventPublicPathBySlugOrId } from "@/lib/business/resolveCanonicalEventPublicPath";
import { buildOgMeta } from "@/lib/seo/buildOgMeta";
import { resolveEventCanonicalUrl } from "@/lib/seo/resolveEventCanonicalUrl";
import { fetchReelsThumbnail } from "@/lib/instagram/fetchReelsThumbnail";
import { parseVideoUrl } from "@/lib/media/parseVideoUrl";
import { getCityDisplayName, getCityNominativeName } from "@/lib/city/cityDisplayNames";
import { loadSimilarActivitiesWithTrace } from "@/lib/event/loadSimilarActivities";

interface EventPublicPageProps {
  params: Promise<{ city: string; slugOrId: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

function searchParamsToSuffix(
  sp: Record<string, string | string[] | undefined> | undefined,
): string {
  if (!sp || typeof sp !== "object") return "";
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) {
    if (v === undefined) continue;
    if (Array.isArray(v)) v.forEach((x) => u.append(k, x));
    else u.set(k, v);
  }
  const s = u.toString();
  return s ? `?${s}` : "";
}

function parseRobots(s: string | null | undefined): Metadata["robots"] | undefined {
  const raw = (s ?? "").trim().toLowerCase();
  if (!raw) return undefined;
  const parts = raw.split(",").map((x) => x.trim());
  const index = parts.includes("noindex")
    ? false
    : parts.includes("index")
      ? true
      : undefined;
  const follow = parts.includes("nofollow")
    ? false
    : parts.includes("follow")
      ? true
      : undefined;
  return { index, follow };
}

export async function generateMetadata({ params, searchParams }: EventPublicPageProps): Promise<Metadata> {
  const { city, slugOrId } = await params;
  const sp = (await searchParams) ?? {};
  const fromDb = await loadPublicActivityForCityPage(city, slugOrId);
  if (fromDb?._redirectToSlug) {
    permanentRedirect(`/${city}/events/${fromDb._redirectToSlug}${searchParamsToSuffix(sp)}`);
  }
  if (!fromDb) {
    const canonicalPath = await resolveCanonicalEventPublicPathBySlugOrId(slugOrId);
    if (canonicalPath && canonicalPath !== `/${city}/events/${slugOrId}`) {
      permanentRedirect(`${canonicalPath}${searchParamsToSuffix(sp)}`);
    }
    notFound();
  }

  const publicBase = getCanonicalPublicAppUrl();
  const canonical = resolveEventCanonicalUrl({
    seoCanonicalUrl: fromDb.seoCanonicalUrl,
    citySlug: city,
    slug: fromDb.slug,
    id: fromDb.id,
    publicBase,
  });
  const cityName = getCityDisplayName(city);

  const title = fromDb.seoTitle?.trim() || `${fromDb.title} в ${cityName} — mamaGo`;
  const description =
    fromDb.seoDescription?.trim() || fromDb.shortDesc || `Событие для детей и родителей в ${cityName}.`;

  return {
    ...buildOgMeta({
      preview: "compact",
      title,
      description,
      image: fromDb.seoOgImage?.trim() || fromDb.coverImageUrl,
      url: canonical,
      robots: parseRobots(fromDb.seoRobots) ?? { index: true, follow: true },
    }),
    alternates: { canonical },
  };
}

export default async function CityEventPublicPage({ params, searchParams }: EventPublicPageProps) {
  const { city, slugOrId } = await params;
  const sp = (await searchParams) ?? {};

  const fromDb = await loadPublicActivityForCityPage(city, slugOrId);
  if (fromDb) {
    if (fromDb._redirectToSlug) {
      permanentRedirect(`/${city}/events/${fromDb._redirectToSlug}${searchParamsToSuffix(sp)}`);
    }

    const publicBase = getCanonicalPublicAppUrl();
    const canonicalUrl = resolveEventCanonicalUrl({
      seoCanonicalUrl: fromDb.seoCanonicalUrl,
      citySlug: city,
      slug: fromDb.slug,
      id: fromDb.id,
      publicBase,
    });
    const locationName =
      fromDb.venue?.place?.title ||
      fromDb.venue?.title ||
      fromDb.place?.title ||
      undefined;
    const locationAddress =
      fromDb.venue?.place?.formattedAddr ||
      fromDb.venue?.place?.customAddress ||
      fromDb.venue?.place?.shortAddress ||
      fromDb.venue?.addressLine ||
      fromDb.place?.formattedAddr ||
      fromDb.place?.customAddress ||
      fromDb.place?.shortAddress ||
      undefined;
    // The route city is a listing/canonical concern, not proof of the physical address locality.
    // If the venue/place city is unknown, omit addressLocality instead of inventing it from the URL.
    const locationCitySlug =
      fromDb.venue?.place?.city?.slug ||
      fromDb.venue?.city?.slug ||
      fromDb.place?.city?.slug ||
      undefined;
    const generatedJsonLd = buildEventJsonLd({
      canonicalUrl,
      title: fromDb.title,
      description: fromDb.shortDesc,
      image: fromDb.seoOgImage?.trim() || fromDb.coverImageUrl,
      startDate: fromDb.schemaStartDate,
      sessions: fromDb.sessions,
      format: fromDb.format,
      location:
        locationName || locationAddress
          ? {
              name: locationName,
              address: locationAddress,
              addressLocality: locationCitySlug
                ? getCityNominativeName(locationCitySlug)
                : undefined,
            }
          : undefined,
      pricing: {
        mode: fromDb.priceMode,
        priceFrom: fromDb.priceFrom,
        currency: fromDb.currency,
      },
      publicBaseUrl: publicBase,
    });
    const overrideJsonLd =
      fromDb.seoJsonLdOverride && typeof fromDb.seoJsonLdOverride === "object"
        ? (fromDb.seoJsonLdOverride as Record<string, unknown>)
        : null;
    const jsonLd =
      overrideJsonLd && !eventJsonLdOverrideHasMissingStartDate(overrideJsonLd)
        ? fillEventJsonLdOverrideAddress(overrideJsonLd, generatedJsonLd)
        : generatedJsonLd;
    const breadcrumbJsonLd = buildBreadcrumbJsonLd(
      [
        { name: "Главная", path: "/" },
        { name: getCityNominativeName(city), path: `/${city}` },
        { name: "Афиша", path: `/${city}/events` },
        { name: fromDb.title, path: `/${city}/events/${fromDb.slug ?? fromDb.id}` },
      ],
      publicBase,
    );

    const user = await getCurrentUser();
    // The public Edit control must use the same authorization as the editor.
    // Ownership alone is insufficient: business managers and staff may edit,
    // while former owners must not be shown a non-working action.
    const canEditEvent = user != null && await canEditEventActivity(user, {
      id: fromDb.id,
      type: ActivityType.EVENT,
    });
    const ownerEditHref = canEditEvent ? editorEventEditHref(fromDb.id) : undefined;

    const previewBannerLabel =
      fromDb.status === ContentStatus.PENDING_UPDATE
        ? "Изменения на проверке"
        : undefined;

    // Try to get the actual Reels thumbnail (og:image from the Reel page).
    // Cached 24 h by Next.js fetch cache; falls back to event poster on error.
    const rawReelsUrl =
      fromDb.scheduleJson &&
      typeof fromDb.scheduleJson === "object" &&
      "reelsUrl" in fromDb.scheduleJson &&
      typeof (fromDb.scheduleJson as Record<string, unknown>).reelsUrl === "string"
        ? ((fromDb.scheduleJson as Record<string, unknown>).reelsUrl as string).trim()
        : null;
    const reelsThumbnailUrl = rawReelsUrl && parseVideoUrl(rawReelsUrl)?.type === "instagram"
      ? await fetchReelsThumbnail(rawReelsUrl)
      : null;

    const similarResult = fromDb.eventCategory?.id
      ? await loadSimilarActivitiesWithTrace({
          activityId: fromDb.id,
          cityId: fromDb.cityId,
          citySlug: city,
          eventCategoryId: fromDb.eventCategory.id,
          // Запас под клиентский фильтр по выбранной аудитории (EventPageView показывает первые 4 подходящих).
          limit: 12,
          sameCategoryOnly: true,
          userId: user?.id ?? null,
        })
      : { similar: [], recommendationRunId: null };
    const similar = similarResult.similar;

    const data = {
      ...withEventPagePriceData(
        buildEventPageDataFromPrismaActivity(fromDb, {
          citySlug: city,
          ownerEditHref,
          previewBannerLabel,
          reelsThumbnailUrl: reelsThumbnailUrl ?? undefined,
          similar,
        }),
        fromDb.priceItems,
      ),
      similarRunId: similarResult.recommendationRunId,
    };
    const faqJsonLd = buildFaqJsonLd(data.faqItems);

    return (
      <>
        <AnalyticsDetailBeacon
          entityType="EVENT"
          entityId={fromDb.id}
          vertical="CITY"
          cityId={fromDb.cityId}
          citySlug={city}
        />
        <JsonLd
          data={[jsonLd, breadcrumbJsonLd, faqJsonLd].filter(Boolean) as Record<string, unknown>[]}
        />
        <EventPageView data={data} publicReviews={previewBannerLabel ? undefined : <Suspense fallback={null}><PublicEventReviews eventId={fromDb.id} /></Suspense>} />
      </>
    );
  }

  const canonicalPath = await resolveCanonicalEventPublicPathBySlugOrId(slugOrId);
  if (canonicalPath && canonicalPath !== `/${city}/events/${slugOrId}`) {
    permanentRedirect(`${canonicalPath}${searchParamsToSuffix(sp)}`);
  }

  notFound();
}
