import { getBlockedEventLandingSlugs } from "@/server/discovery/eventLandingAddresses";
import { loadHomeEvents } from "@/server/services/recommendations/familyPicks/home";
import { HomeEventsBoundary } from "@/features/city-home/components/HomeEventsBoundary";
import { ActiveOccasionsProvider } from "@/components/discovery/FestiveOccasion";
import { getActivePublicOccasions } from "@/lib/discovery/occasions";
import { CityHomeGeneralEvents } from "@/features/city-home/components/CityHomeGeneralEvents";
import { CityHomeSection } from "@/features/city-home/components/CityHomeSection";
import { Suspense } from "react";
import { Container } from "@/components/ui/Container";
import { StoriesSection } from "@/features/stories/components/StoriesSection";
import { CityHomeFamilyPicks } from "@/features/city-home/components/CityHomeFamilyPicks";
import { CityHomeBirthdayCta } from "@/features/city-home/components/CityHomeBirthdayCta";
import { CityHomeBirthdayOffers } from "@/features/city-home/components/CityHomeBirthdayOffers";
import { getPublicBirthdayCatalog } from "@/server/birthday/catalog.service";
import { ActivationBannerHost } from "@/features/city-home/components/ActivationBannerHost";
import { getHeroContext } from "@/features/hero-weather/lib/get-hero-context";
import { getCityCoordsBySlug, getDefaultBelarusFallbackCoords } from "@/features/hero-weather/lib/belarus-city-coordinates";
import { buildWeatherStoryModel } from "@/features/hero-weather/lib/weather-story-model";
import { WeatherStoryRing, WeatherStoryRingSkeleton } from "@/features/stories/components/WeatherStoryRing";
import { DiscoveryIntentTabs } from "@/components/city/DiscoveryIntentTabs";
import {
  CityHomeClassesSection,
  CityHomeJournalSection,
  CityHomeRoutesSection,
} from "@/features/city-home/components/CityHomeContentRows";
import { getCurrentUser } from "@/lib/auth/server";
import { listPublicRoutesByCity, listPublicRoutesByCityIds } from "@/server/services/route.service";
import { getCityNominativeName, getCityLocativePhrase } from "@/lib/city/cityDisplayNames";
import { listCityHomeArticles } from "@/server/article/listCityHomeArticles";
import { listPopulatedCityBlogCategories } from "@/server/article/cityBlogCategories";
import { listNearbyCities, type NearbyCity } from "@/server/city/listNearbyCities";
import { getClassesDiscoveryFeed } from "@/server/discovery/classesDiscoveryFeed";
import { listPopulatedDiscoveryClassChips } from "@/server/discovery/classChips";
import type { PublicRouteCardModel } from "@/components/routes/types";
import { summarizeRouteBudget } from "@/lib/routes/routeBudget";
import { getHomeSectionAvailability } from "@/features/city-home/config/homeSectionAvailability";
import { loadNearbyOnlyWhenEmpty } from "@/features/city-home/lib/loadNearbyOnlyWhenEmpty";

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

type HeroPersonaMode = "self" | "guest";

/**
 * Weather is a slow, best-effort external call (Open-Meteo) — it must never
 * hold up the rest of the page. This is rendered inside a Suspense boundary
 * so a ring-sized skeleton streams immediately and the «Погода» story ring
 * swaps in once the real reading resolves (or disappears if there is none).
 */
async function HeroWeatherSection({
  cityId,
  citySlug,
  cityName,
  cityCenterLat,
  cityCenterLng,
  userName,
  personaMode,
}: {
  cityId: string;
  citySlug: string;
  cityName: string;
  cityCenterLat?: number;
  cityCenterLng?: number;
  userName: string | null;
  personaMode: HeroPersonaMode;
}) {
  const heroModel = await getHeroContext({
    cityId,
    citySlug,
    cityName,
    cityCenterLat,
    cityCenterLng,
    userName,
    personaMode,
  });
  const timeZone = getCityCoordsBySlug(citySlug)?.timezone ?? getDefaultBelarusFallbackCoords().timezone;
  // Weather lives in the Stories rail as its first ring; no text weather line on the home page.
  return <WeatherStoryRing model={buildWeatherStoryModel(heroModel, { timeZone })} />;
}

export default async function CityHomePage({ city }: CityHomePageProps) {
  const sectionAvailability = getHomeSectionAvailability();

  // Independent server work starts immediately; nothing here waits on the
  // external weather call (see HeroWeatherSection below).
  const userPromise = getCurrentUser();
  const localRoutesPromise = sectionAvailability.routes
    ? listPublicRoutesByCity(city.id).catch(() => [])
    : Promise.resolve([]);
  const journalArticlesPromise = listCityHomeArticles(city);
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
    user,
    localRoutes,
    journalArticles,
    journalCategories,
    birthdayOffers,
    localClasses,
    classChips,
    nearbyRoutes,
    nearbyClasses,
  ] = await Promise.all([
    userPromise,
    localRoutesPromise,
    journalArticlesPromise,
    journalCategoriesPromise,
    birthdayOffersPromise,
    localClassesPromise,
    classChipsPromise,
    nearbyRoutesPromise,
    nearbyClassesPromise,
  ]);

  const personaMode: HeroPersonaMode = user ? "self" : "guest";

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
    <div className="min-h-screen pb-20">
      {/* Mobile (< lg, where MobileHeader has no section tabs): the header's categories sit right under it. */}
      <Container className="pt-6 lg:pt-[30px]">
        {/* The sections below stream in and change with the visitor, so the page keeps its own stable H1. */}
        <h1 className="sr-only">{`Куда сходить с ребёнком или всей семьёй ${getCityLocativePhrase(city.slug)}`}</h1>
        <div className="mb-10 lg:hidden">
          <DiscoveryIntentTabs city={city.slug} currentIntent={null} variant="chips" />
        </div>
        {/* Mobile: 40px above and below the stories row (≈28px box gap + the heading's own line-height offset). */}
        <div className="space-y-[53px] max-lg:[&>*:first-child]:mb-[28px]">
        <StoriesSection cityId={city.id} citySlug={city.slug}
          leading={
            <Suspense fallback={<WeatherStoryRingSkeleton />}>
              <HeroWeatherSection
                cityId={city.id}
                citySlug={city.slug}
                cityName={city.name}
                cityCenterLat={city.centerLat ?? city.lat ?? undefined}
                cityCenterLng={city.centerLng ?? city.lng ?? undefined}
                userName={user?.displayName?.trim() || user?.email?.split("@")[0] || null}
                personaMode={personaMode}
              />
            </Suspense>
          }
        />

        <ActivationBannerHost />

        <Suspense fallback={<CityHomeSection title={user
          ? "События, которые подходят вашей семье"
          : `Куда пойти с ребёнком ${getCityLocativePhrase(city.slug)}`}>
          <div className="h-48 animate-pulse rounded-2xl bg-muted/30" role="status" aria-label="Загружаем события" />
        </CityHomeSection>}>
          <HomeEventsStream eventsPromise={eventsPromise} citySlug={city.slug} authenticated={Boolean(user)} />
        </Suspense>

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

        <CityHomeJournalSection articles={journalArticles} categories={journalCategories} />
        </div>
      </Container>
    </div>
  );
}


/** Streaming boundary: sparse geography fallback must not block first paint of
 * the header, Stories, article previews, or other independent home sections. */
async function HomeEventsStream({
  eventsPromise, citySlug, authenticated,
}: {
  eventsPromise: Promise<Awaited<ReturnType<typeof loadHomeEvents>> | { mode: "error"; actorId: null }>;
  citySlug: string;
  authenticated: boolean;
}) {
  // Holiday chips (e.g. «Новый год») follow the admin date range; failures just hide them.
  const [events, activeOccasions, blockedLandings] = await Promise.all([
    eventsPromise,
    getActivePublicOccasions().catch(() => []),
    getBlockedEventLandingSlugs(citySlug),
  ]);
  return (
    <ActiveOccasionsProvider occasions={activeOccasions}>
        {events.mode === "error" ? <CityHomeSection title="Мероприятия для семьи"><p role="alert">Не удалось проверить профиль. Обновите страницу, чтобы повторить.</p></CityHomeSection> :
          <HomeEventsBoundary key={`${events.actorId}:${citySlug}:${events.mode}`} actorId={events.actorId} citySlug={citySlug}>
            {events.mode === "personal" ? <CityHomeFamilyPicks citySlug={citySlug} initialContext={events.context} blockedLandings={blockedLandings} /> :
              <CityHomeGeneralEvents activities={events.activities} citySlug={citySlug}
                periodLabel={events.periodLabel} authenticated={authenticated} blockedLandings={blockedLandings} />}
          </HomeEventsBoundary>}
    </ActiveOccasionsProvider>
  );
}
