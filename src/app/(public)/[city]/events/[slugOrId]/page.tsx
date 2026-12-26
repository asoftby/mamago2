import { EventDetailRouteMarker } from "@/contexts/PublicationIntentContext";
import { parseEventLandingPath } from "@/lib/discovery/eventLandings";
import { EventLandingPage, generateEventLandingMetadata } from "@/components/city/EventLandingPage";
import { resolveEventLandingAddress } from "@/server/discovery/eventLandingAddresses";
import Link from "next/link";
import { cache, Suspense } from "react";
import { SimilarEventsSection } from "@/components/event-page/SimilarEventsSection";
import type { EventPageSimilar } from "@/lib/event/eventPageTypes";
import { loadArchivedEventSeoPage, isDeletedEventPublicPath } from "@/server/services/events/eventSeoHistory";
import { getLocalDateKey } from "@/lib/date/localDateKey";
import { extractPlainTextFromHtml } from "@/lib/richtext/utils";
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
  buildEventJsonLdList,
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

const loadEventRouteData = cache(async (city: string, slugOrId: string) => {
  const [deleted, archived, live] = await Promise.all([
    isDeletedEventPublicPath(city, slugOrId),
    loadArchivedEventSeoPage(city, slugOrId),
    loadPublicActivityForCityPage(city, slugOrId),
  ]);
  return { deleted, archived, fromDb: archived ? null : live };
});

function eventBreadcrumbJsonLd(city: string, title: string, slugOrId: string) {
  return buildBreadcrumbJsonLd(
    [
      { name: "Главная", path: "/" },
      { name: getCityNominativeName(city), path: `/${city}` },
      { name: "Афиша", path: `/${city}/events` },
      { name: title, path: `/${city}/events/${slugOrId}` },
    ],
    getCanonicalPublicAppUrl(),
  );
}

function HistoricalEventPage({ id, title, description, cover, lastSessionAt, citySlug, cityId, completed, similar = [] }: {
  id: string; title: string; description: string; cover: string | null;
  lastSessionAt: Date | null; citySlug: string; cityId: string | null;
  completed: boolean; similar?: EventPageSimilar[];
}) {
  return <main className="mx-auto max-w-3xl space-y-6 px-4 py-8">
    <Link href={`/${citySlug}/events`} className="text-sm underline">Афиша города</Link>
    <p className="text-sm text-muted-foreground">{completed ? "Событие завершилось" : "Событие в архиве"}</p>
    <h1 className="text-3xl font-semibold">{title}</h1>
    {lastSessionAt ? <p className="text-sm text-muted-foreground">Последняя дата в расписании: {lastSessionAt.toLocaleDateString("ru-RU", {timeZone:"Europe/Minsk"})}</p> : null}
    {cover ? <img src={cover} alt={title} className="max-h-96 rounded-xl object-contain" /> : null}
    <p className="whitespace-pre-line leading-relaxed">{extractPlainTextFromHtml(description)}</p>
    <Link href={`/${citySlug}/events`} className="inline-flex rounded-xl bg-primary px-4 py-3 text-primary-foreground">Посмотреть актуальные события</Link>
    {similar.length ? <SimilarEventsSection items={similar} allHref={`/${citySlug}/events`} /> : null}
    <AnalyticsDetailBeacon entityType="EVENT" entityId={id} vertical="CITY" cityId={cityId} citySlug={citySlug}/>
  </main>;
}

export async function generateMetadata({ params, searchParams }: EventPublicPageProps): Promise<Metadata> {
  const { city, slugOrId } = await params;
  const sp = (await searchParams) ?? {};
  const landing = await resolveEventLandingAddress(city, slugOrId);
  if (landing) return generateEventLandingMetadata(city, landing, sp);

  const { deleted, archived, fromDb } = await loadEventRouteData(city, slugOrId);
  if (deleted) notFound();
  if (fromDb?._redirectToSlug) {
    permanentRedirect(`/${city}/events/${fromDb._redirectToSlug}${searchParamsToSuffix(sp)}`);
  }
  if (!fromDb) {
    if (archived) {
      const path = `/${archived.citySlug}/events/${archived.slug}`;
      if (path !== `/${city}/events/${slugOrId}`) permanentRedirect(path + searchParamsToSuffix(sp));
      const canonical = getCanonicalPublicAppUrl().replace(/\/$/,"") + path;
      return {
        ...buildOgMeta({ preview: "compact", title: archived.seoTitle || `${archived.title} — mamaGo`,
          description: archived.seoDescription || archived.shortDesc, image: archived.coverImageUrl,
          url: canonical, robots: parseRobots(archived.seoRobots) ?? { index: true, follow: true } }),
        alternates: { canonical },
      };
    }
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

  const landing = await resolveEventLandingAddress(city, slugOrId);
  if (landing) return <EventLandingPage city={city} landing={landing} searchParams={sp} />;

  const path = `/${city}/events/${slugOrId}`;
  const detailMarker = parseEventLandingPath(path) ? <EventDetailRouteMarker path={path} /> : null;
  const { deleted, archived, fromDb } = await loadEventRouteData(city, slugOrId);
  if (deleted) notFound();
  if (fromDb) {
    if (fromDb._redirectToSlug) {
      permanentRedirect(`/${city}/events/${fromDb._redirectToSlug}${searchParamsToSuffix(sp)}`);
    }

    // A session that has only started today is not necessarily over.
    const completed = fromDb.status === ContentStatus.PUBLISHED &&
      (fromDb.scheduleMode === "ONE_TIME" || fromDb.scheduleMode === "MULTI_DATE") &&
      fromDb.sessions.length === 0 && fromDb.schemaStartDate &&
      getLocalDateKey(fromDb.schemaStartDate) < getLocalDateKey(new Date());
    if (completed) {
      const similar = fromDb.eventCategory?.id ? await loadSimilarActivitiesWithTrace({
        activityId: fromDb.id, cityId: fromDb.cityId, citySlug: city,
        eventCategoryId: fromDb.eventCategory.id, limit: 12, sameCategoryOnly: true, userId: null,
      }) : { similar: [] };
      return <>{detailMarker}<JsonLd data={[eventBreadcrumbJsonLd(city, fromDb.title, fromDb.slug ?? fromDb.id)].filter(Boolean) as Record<string, unknown>[]}/><HistoricalEventPage id={fromDb.id} title={fromDb.title} description={fromDb.description || fromDb.shortDesc}
        cover={fromDb.coverImageUrl} lastSessionAt={fromDb.schemaStartDate} citySlug={city} cityId={fromDb.cityId}
        completed={true} similar={similar.similar}/></>;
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
    const jsonLdInput = {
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
    };
    const breadcrumbJsonLd = eventBreadcrumbJsonLd(city, fromDb.title, fromDb.slug ?? fromDb.id);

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
    // Built after page data so the organizer in the markup is the one shown on the page.
    const eventInput = { ...jsonLdInput, organizerName: data.organizer?.name };
    const generatedJsonLd = buildEventJsonLd(eventInput);
    const overrideJsonLd =
      fromDb.seoJsonLdOverride && typeof fromDb.seoJsonLdOverride === "object"
        ? (fromDb.seoJsonLdOverride as Record<string, unknown>)
        : null;
    const jsonLd =
      overrideJsonLd && !eventJsonLdOverrideHasMissingStartDate(overrideJsonLd)
        ? [fillEventJsonLdOverrideAddress(overrideJsonLd, generatedJsonLd)]
        : buildEventJsonLdList(eventInput);
    const faqJsonLd = buildFaqJsonLd(data.faqItems);

    return (
      <>
        {detailMarker}
        <AnalyticsDetailBeacon
          entityType="EVENT"
          entityId={fromDb.id}
          vertical="CITY"
          cityId={fromDb.cityId}
          citySlug={city}
        />
        <JsonLd
          data={[...jsonLd, breadcrumbJsonLd, faqJsonLd].filter(Boolean) as Record<string, unknown>[]}
        />
        <EventPageView data={data} publicReviews={previewBannerLabel ? undefined : <Suspense fallback={null}><PublicEventReviews eventId={fromDb.id} /></Suspense>} />
      </>
    );
  }

  if (archived) {
    const path = `/${archived.citySlug}/events/${archived.slug}`;
    if (path !== `/${city}/events/${slugOrId}`) permanentRedirect(path + searchParamsToSuffix(sp));
    return <>{detailMarker}<JsonLd data={[eventBreadcrumbJsonLd(archived.citySlug, archived.title, archived.slug)].filter(Boolean) as Record<string, unknown>[]}/><HistoricalEventPage id={archived.activityId} title={archived.title}
      description={archived.description || archived.shortDesc} cover={archived.coverImageUrl}
      lastSessionAt={archived.lastSessionAt} citySlug={archived.citySlug} cityId={archived.cityId}
      completed={false}/></>;
  }
  const canonicalPath = await resolveCanonicalEventPublicPathBySlugOrId(slugOrId);
  if (canonicalPath && canonicalPath !== `/${city}/events/${slugOrId}`) {
    permanentRedirect(`${canonicalPath}${searchParamsToSuffix(sp)}`);
  }

  notFound();
}
