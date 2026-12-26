import { getBlockedEventLandingSlugs } from "@/server/discovery/eventLandingAddresses";
import { loadHomeEvents } from "@/server/services/recommendations/familyPicks/home";
import { HomeEventsBoundary } from "@/features/city-home/components/HomeEventsBoundary";
import { ActiveOccasionsProvider } from "@/components/discovery/FestiveOccasion";
import { getActivePublicOccasions } from "@/lib/discovery/occasions";
import { CityHomeGeneralEvents } from "@/features/city-home/components/CityHomeGeneralEvents";
import { Suspense } from "react";
import { CityHomeFamilyPicks } from "@/features/city-home/components/CityHomeFamilyPicks";
import { CityHomeBirthdayCta } from "@/features/city-home/components/CityHomeBirthdayCta";
import { CityHomeBirthdayOffers } from "@/features/city-home/components/CityHomeBirthdayOffers";
import { getPublicBirthdayCatalog } from "@/server/birthday/catalog.service";
import {
  CityHomeClassesSection,
  CityHomeRoutesSection,
} from "@/features/city-home/components/CityHomeContentRows";
import { getCurrentUser } from "@/lib/auth/server";
import { listPublicRoutesByCity, listPublicRoutesByCityIds } from "@/server/services/route.service";
import { getCityNominativeName, getCityLocativePhrase } from "@/lib/city/cityDisplayNames";
import { listCityHomeArticles, listCityHomeNews } from "@/server/article/listCityHomeArticles";
import { listPopulatedCityBlogCategories } from "@/server/article/cityBlogCategories";
import { HomeJournalSection } from "@/features/city-home/components/HomeJournalSection";
import { listNearbyCities, type NearbyCity } from "@/server/city/listNearbyCities";
import { getClassesDiscoveryFeed } from "@/server/discovery/classesDiscoveryFeed";
import { listPopulatedDiscoveryClassChips } from "@/server/discovery/classChips";
import type { PublicRouteCardModel } from "@/components/routes/types";
import { summarizeRouteBudget } from "@/lib/routes/routeBudget";
import { getHomeSectionAvailability } from "@/features/city-home/config/homeSectionAvailability";
import { loadNearbyOnlyWhenEmpty } from "@/features/city-home/lib/loadNearbyOnlyWhenEmpty";
import { ActivationBannerHost } from "@/features/city-home/components/ActivationBannerHost";
import { HomeWhoRow } from "@/features/city-home/components/HomeWhoRow";
import { HomeBirthdayBanner } from "@/features/city-home/components/HomeBirthdayBanner";
import { BreakingNewsStories } from "@/components/journal/BreakingNewsStories";
import { loadStories, StoriesSection } from "@/features/stories/components/StoriesSection";
import { buildPublicPath } from "@/lib/routing/surface";

// Wider local candidate pool for audience ranking, without inflating the visible carousel.
const HOME_PERSONALIZATION_CANDIDATE_TAKE = 96;

export type CityHomePageCity = {
  id: string;
  slug: string;
  name: string;
  centerLat: number | null;
  centerLng: number | null;
  lat: number | null;
  lng: number | null;
};

interface CityHomePageProps {
  city: CityHomePageCity;
}

export default async function CityHomePage({ city }: CityHomePageProps) {
  const sectionAvailability = getHomeSectionAvailability();

  // Independent server work starts immediately.
  const userPromise = getCurrentUser();
  const localRoutesPromise = sectionAvailability.routes
    ? listPublicRoutesByCity(city.id).catch(() => [])
    : Promise.resolve([]);
  const storiesPromise = loadStories({ cityId: city.id, citySlug: city.slug });
  const newsPromise = listCityHomeNews(city).catch(() => []);
  const articlesPromise = listCityHomeArticles(city).catch(() => []);
  const journalCategoriesPromise = listPopulatedCityBlogCategories(city).catch(() => []);
  const birthdayOffersPromise = sectionAvailability.birthday
    ? getPublicBirthdayCatalog(city.slug, 120).catch(() => [])
    : Promise.resolve([]);
  const classChipsPromise = sectionAvailability.classes ? listPopulatedDiscoveryClassChips(city.id, city.slug).catch(() => []) : Promise.resolve([]);
  const localClassesPromise = sectionAvailability.classes
    ? getClassesDiscoveryFeed(city.id, city.slug, {
        take: HOME_PERSONALIZATION_CANDIDATE_TAKE, productTypes: ["REGULAR_ACTIVITY"], homeGeoFallback: true,
      }).catch(() => [])
    : Promise.resolve([]);

  // Nearby candidates are a fallback, not another unconditional home feed.
  // Share the city lookup when both local sections are empty.
  let nearbyCitiesPromise: Promise<NearbyCity[]> | undefined;
  const nearbyCities = () => nearbyCitiesPromise ??= listNearbyCities(city).catch(() => []);
  const nearbyRoutesPromise = sectionAvailability.routes
    ? loadNearbyOnlyWhenEmpty(localRoutesPromise, () => nearbyCities().then(nearby =>
        nearby.length ? listPublicRoutesByCityIds(nearby.map(c => c.id)).catch(() => []) : []))
    : Promise.resolve([]);
  const nearbyClassesPromise = sectionAvailability.classes
    ? loadNearbyOnlyWhenEmpty(localClassesPromise, () => nearbyCities().then(nearby =>
        Promise.all(nearby.map(nearbyCity => getClassesDiscoveryFeed(nearbyCity.id, nearbyCity.slug, {
          take: HOME_PERSONALIZATION_CANDIDATE_TAKE, productTypes: ["REGULAR_ACTIVITY"],
        }).catch(() => []))).then(groups => groups.flat())))
    : Promise.resolve([]);

  const eventsPromise = userPromise.then(user => loadHomeEvents(user?.id ?? null, city.id, city.slug))
    .catch(() => ({ mode: "error" as const, actorId: null }));

  const [
    , // пользователь нужен только потоку событий выше
    localRoutes,
    birthdayOffers,
    localClasses,
    classChips,
    nearbyRoutes,
    nearbyClasses,
    news,
    articles,
    journalCategories,
  ] = await Promise.all([
    userPromise,
    localRoutesPromise,
    birthdayOffersPromise,
    localClassesPromise,
    classChipsPromise,
    nearbyRoutesPromise,
    nearbyClassesPromise,
    newsPromise,
    articlesPromise,
    journalCategoriesPromise,
  ]);

  const mapRoutePreview = (r: (typeof localRoutes)[number]): PublicRouteCardModel => {
    const budgetSummary = summarizeRouteBudget(r.stops);

    return {
      id: r.id,
      slug: r.slug,
      title: r.title,
      ageTags: r.ageTags,
      budgetLevel: r.budgetLevel,
      budgetLabel: budgetSummary.label,
      budgetNote: budgetSummary.note,
      cityName: r.city?.name ?? city.name,
      coverImageUrl:
        r.coverImageUrl ??
        r.stops.find((s) => s.photoUrl)?.photoUrl ??
        "https://images.unsplash.com/photo-1513884923967-4b182ef1671f?q=80&w=1200",
      authorName: r.author?.email?.split("@")[0] ?? null,
      isEditorial: r.authorId === null,
      stopsCount: r.stops.length,
      stops: r.stops.map((s) => ({
        id: s.id,
        order: s.order,
        address: s.place?.title ?? s.customTitle ?? s.address ?? "",
        note: s.note,
        photoUrl: s.photoUrl ?? "",
        lat: s.lat ?? undefined,
        lng: s.lng ?? undefined,
      })),
    };
  };

  const localRoutesPreview = localRoutes.map(mapRoutePreview);
  const nearbyRoutesPreviewDb = nearbyRoutes.map(mapRoutePreview);
  const localRouteItems = localRoutesPreview.slice(0, 6);
  const nearbyRouteItems = nearbyRoutesPreviewDb.slice(0, 6);
  const classesMode = localClasses.length > 0 ? "local" : nearbyClasses.length > 0 ? "nearby" : "empty";
  const routesMode = localRouteItems.length > 0 ? "local" : nearbyRouteItems.length > 0 ? "nearby" : "empty";


  return (
    <div className="min-h-screen bg-white pb-11 lg:pb-16">
      <div className="mx-auto w-full max-w-[1200px] px-6 pt-7 lg:px-8 lg:pt-8">
        {/* The sections below stream in and change with the visitor, so the page keeps its own stable H1. */}
        <h1 className="sr-only">{`Куда сходить с ребёнком или всей семьёй ${getCityLocativePhrase(city.slug)}`}</h1>
        {/* Family row, a birthday reminder, news, stories, events, journal. Weather lives in the header. */}
        <div className="lg:flex lg:items-center lg:justify-between lg:gap-8">
          <HomeWhoRow citySlug={city.slug} />
          {sectionAvailability.birthday ? <HomeBirthdayBanner citySlug={city.slug} /> : null}
        </div>
        <ActivationBannerHost />
        <div className="mt-7 empty:hidden lg:mt-16">
          <BreakingNewsStories news={news} basePath={buildPublicPath(`/${city.slug}/blog`)} citySlug={city.slug} section="home" />
        </div>
        <Suspense fallback={null}>
          <StoriesSection storiesPromise={storiesPromise} hideNews={news.length > 0} />
        </Suspense>

        <Suspense fallback={<div className="mt-11 h-48 animate-pulse rounded-2xl bg-muted/30" role="status" aria-label="Загружаем события" />}>
          <HomeEventsStream eventsPromise={eventsPromise} citySlug={city.slug} />
        </Suspense>

        {/* Sections below the events: released ones. */}
        <div className="mt-11 space-y-11 empty:hidden lg:mt-16 lg:space-y-16">
        {sectionAvailability.classes ? (
          <CityHomeClassesSection
            cityName={getCityNominativeName(city.slug)}
            activities={classesMode === "local" ? localClasses : nearbyClasses}
            classChips={classChips.filter(chip => chip.isActive && chip.slug !== "all").map(chip => ({ slug: chip.slug, title: chip.title }))}
            mode={classesMode}
          />
        ) : null}

        {sectionAvailability.birthday && (birthdayOffers?.length ?? 0) > 0 ? (
          <>
            <CityHomeBirthdayCta />
            <CityHomeBirthdayOffers offers={birthdayOffers ?? []} />
          </>
        ) : null}

        {sectionAvailability.routes ? (
          <CityHomeRoutesSection
            routes={routesMode === "local" ? localRouteItems : nearbyRouteItems}
            mode={routesMode}
          />
        ) : null}
        </div>

        <HomeJournalSection articles={articles} categories={journalCategories} />
      </div>
    </div>
  );
}


/** Streaming boundary: sparse geography fallback must not block first paint of
 * the header, family row, article previews, or other independent home sections. */
async function HomeEventsStream({
  eventsPromise, citySlug,
}: {
  eventsPromise: Promise<Awaited<ReturnType<typeof loadHomeEvents>> | { mode: "error"; actorId: null }>;
  citySlug: string;
}) {
  // Holiday chips (e.g. «Новый год») follow the admin date range; failures just hide them.
  const [events, activeOccasions, blockedLandings] = await Promise.all([
    eventsPromise,
    getActivePublicOccasions().catch(() => []),
    getBlockedEventLandingSlugs(citySlug),
  ]);
  return (
    <ActiveOccasionsProvider occasions={activeOccasions}>
        {events.mode === "error" ? <p role="alert" className="mt-7 text-sm text-muted-foreground">Не удалось проверить профиль. Обновите страницу, чтобы повторить.</p> :
          <HomeEventsBoundary key={`${events.actorId}:${citySlug}:${events.mode}`} actorId={events.actorId} citySlug={citySlug}>
            {events.mode === "personal" ? <CityHomeFamilyPicks citySlug={citySlug} initialContext={events.context} blockedLandings={blockedLandings} /> :
              <CityHomeGeneralEvents activities={events.activities} citySlug={citySlug}
                periodLabel={events.periodLabel} blockedLandings={blockedLandings} />}
          </HomeEventsBoundary>}
    </ActiveOccasionsProvider>
  );
}
