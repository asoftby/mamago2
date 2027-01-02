import { notFound } from "next/navigation";
import { PartyCategory, Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { findCityBySlug } from "@/server/geo/findCityBySlug";
import { listPublicCitySelectorOptions } from "@/server/city/publicCitySelector";
import { CityDiscoveryShell } from "./CityDiscoveryShell";
import { isDeferredPublicFeatureEnabled } from "@/lib/config/publicReleaseScope";
import { Intent } from "@/lib/intent";
import { listPublicRoutesByCity } from "@/server/services/route.service";
import { getCurrentUser } from "@/lib/auth/server";
import { countKudaDiscoveryEvents, getKudaDiscoveryFeed } from "@/server/discovery/kudaDiscoveryFeed";
import { getClassesDiscoveryFeed } from "@/server/discovery/classesDiscoveryFeed";
import { getClassesListingPage } from "@/server/discovery/classesListingPage";
import { parseClassesFilters, type ClassesFacets } from "@/server/discovery/classesFilters";
import { loadClassesAudience } from "@/server/discovery/classesAudience";
import { getBirthdayDiscoveryPage } from "@/server/discovery/birthdayDiscoveryFeed";
import {
  listDiscoveryClassChips,
  listPopulatedDiscoveryClassChips,
  resolveDiscoveryClassChipSlug,
} from "@/server/discovery/classChips";
import { parseActivityFormatQuery } from "@/domain/activities/activity-format";
import type { PublicRouteCardModel } from "@/components/routes/types";
import { computeMaxBudget, getBudgetStep } from "@/lib/discovery/budgetUtils";
import { summarizeRouteBudget } from "@/lib/routes/routeBudget";
import {
  buildKudaEventFilters,
  loadKudaListingPage,
  parseListingPage,
  toUrlSearchParams,
} from "@/server/discovery/kudaListingPage";
import {
  discoveryFiltersSignature,
  parseAppliedFromUrl,
  type ImplicitListingFilters,
} from "@/features/filters/discovery/discoveryFilterParams";
import type { ActivityMock } from "@/types/activity";
import type { KudaListingProps } from "@/components/discovery/KudaMasonryListing";
import type { EventRuntimeFilters } from "@/server/discovery/eventFilterSemantics";
import { getBlockedEventLandingSlugs } from "@/server/discovery/eventLandingAddresses";
import { loadEventLanding } from "@/server/discovery/eventLandingListing";
import type { EventLanding } from "@/lib/discovery/eventLandings";
import { getActivePublicOccasions } from "@/lib/discovery/occasions";

export type BudgetConfig = { max: number; step: number } | null;

const OTHER_REGION_CAPITALS = new Set(["minsk", "brest", "grodno", "vitebsk", "gomel", "mogilev"]);

interface CityShellProps {
  citySlug: string;
  intent: Intent;
  searchParams: Record<string, string | string[] | undefined>;
  pageTitleOverride?: string;
  eventLanding?: EventLanding;
  /** Filters implied by the route (category hub), applied over `searchParams`. */
  implicitFilters?: ImplicitListingFilters;
}

function isSectionSystemFilterTableMissing(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2021" &&
    String(error.meta?.table ?? "").includes("SectionSystemFilter")
  );
}

export async function CityShell({ citySlug, intent, searchParams: rawSearchParams, pageTitleOverride, implicitFilters, eventLanding }: CityShellProps) {
  // Route-implied filters (category hub) override the query, like before.
  const searchParams = implicitFilters?.category
    ? { ...rawSearchParams, category: implicitFilters.category }
    : rawSearchParams;
  const landingData = eventLanding ? loadEventLanding(citySlug, eventLanding, toUrlSearchParams(searchParams).toString()) : null;
  const [baseCity, user, systemFilters, landing, blockedLandings] = await Promise.all([
    landingData ? null : findCityBySlug(citySlug),
    getCurrentUser(),
    prisma.sectionSystemFilter
      .findMany({
        where: { sectionKey: intent, enabled: true },
        select: { type: true },
      })
      .catch((error) => {
        if (isSectionSystemFilterTableMissing(error)) {
          console.warn(
            "[CityShell] SectionSystemFilter table not found, returning empty system filters",
          );
          return [];
        }
        throw error;
      }),
    landingData,
    intent === "kuda" && !implicitFilters
      ? getBlockedEventLandingSlugs(citySlug)
      : [],
  ]);
  const city = landing?.city ?? baseCity;
  if (!city) notFound();

  const budgetEnabled = systemFilters.some((f) => f.type === "BUDGET");

  let discoveryActivities = undefined;
  let classesPagination: { page: number; totalPages: number; total: number } | undefined;
  let classesFacets: ClassesFacets | undefined;
  let birthdayPagination: { page: number; totalPages: number; total: number } | undefined;
  let classChips = undefined;
  let activeClassChipSlug: string | undefined;
  let budgetConfig: BudgetConfig = null;
  let alternativeEventFilters: EventRuntimeFilters | null = null;
  const activeOccasions = landing?.activeOccasions ?? (intent === "kuda" ? await getActivePublicOccasions() : []);
  const activeOccasionSlugs = new Set(activeOccasions.map((occasion) => occasion.slug));

  if (intent === "birthday") {
    // Only published party-specific offers approved for this section.
    const rawPage = Array.isArray(searchParams.page) ? searchParams.page[0] : searchParams.page;
    const requestedPage = Number(rawPage);
    const filters = parseAppliedFromUrl(toUrlSearchParams(searchParams));
    const [category] = filters.categories;
    const result = await getBirthdayDiscoveryPage(city.id, city.slug, Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1, 24, {
      category: category === "PACKAGE" || Object.values(PartyCategory).includes(category as PartyCategory) ? category as PartyCategory | "PACKAGE" : null,
      age: filters.age,
      free: filters.free,
      priceMin: filters.priceMin,
      priceMax: filters.priceMax,
    });
    if (result.page > result.totalPages && result.total > 0) notFound();
    discoveryActivities = result.activities;
    birthdayPagination = { page: result.page, totalPages: result.totalPages, total: result.total };
    if (budgetEnabled) {
      const max = computeMaxBudget(discoveryActivities);
      if (max) budgetConfig = { max, step: getBudgetStep(max) };
    }
  }
  let kudaListing: KudaListingProps | undefined = undefined;
  if (intent === "kuda") {
    // Events-only browsing of another territory (#795): `explore=1` scopes the
    // candidate query to this city's territory; pagination keeps that scope.
    const explicitTerritorySlug = (Array.isArray(searchParams.explore) ? searchParams.explore[0] : searchParams.explore) === "1" ? citySlug : null;
    const urlParams = landing?.params ?? toUrlSearchParams(searchParams);
    const eventFilters = landing ? landing.eventFilters : buildKudaEventFilters(urlParams, activeOccasionSlugs);
    alternativeEventFilters = !landing && eventFilters ? { ...eventFilters, districtId: null, metroId: null } : null;
    const listing = landing?.listing ?? await loadKudaListingPage({
      cityId: city.id,
      citySlug: city.slug,
      userId: user?.id ?? null,
      searchParams: urlParams,
      page: parseListingPage(searchParams.page),
      activeOccasionSlugs,
      eventFilters: eventFilters ?? undefined,
      explicitTerritorySlug,
    });
    // A page past the end of a non-empty result set does not exist.
    if (listing.page > listing.totalPages && (landing || listing.total > 0)) notFound();
    discoveryActivities = listing.items;
    kudaListing = {
      page: listing.page,
      totalPages: listing.totalPages,
      total: landing && listing.items.length === 0 ? 0 : listing.total,
      offset: listing.offset,
      items: listing.items,
      secondaryHeading: listing.secondaryHeading,
      filtersSignature: discoveryFiltersSignature(parseAppliedFromUrl(urlParams)),
    };
    if (budgetEnabled && eventFilters) {
      let budgetActivities: ActivityMock[] = listing.pool;
      // The slider domain must come from the same candidate pool without its own
      // ceiling, otherwise choosing 50 would collapse max to 50 and make it
      // impossible to increase the budget again.
      if (eventFilters.priceMin != null || eventFilters.priceMax != null) {
        budgetActivities = await getKudaDiscoveryFeed(city.id, city.slug, user?.id ?? null, {
          format: parseActivityFormatQuery(urlParams.get("format")),
          nearby: false,
          explicitTerritorySlug,
          eventFilters: { ...eventFilters, priceMin: null, priceMax: null },
        });
      }
      const max = computeMaxBudget(budgetActivities);
      if (max) budgetConfig = { max, step: getBudgetStep(max) };
    }
  }
  if (intent === "classes") {
    const requestedChip = Array.isArray(searchParams.chip)
      ? searchParams.chip[0]
      : searchParams.chip;
    const freeParam = Array.isArray(searchParams.free)
      ? searchParams.free[0]
      : searchParams.free;
    const priceMaxParam = Array.isArray(searchParams.priceMax)
      ? searchParams.priceMax[0]
      : searchParams.priceMax;
    const classFree = freeParam === "true";
    const classPriceMax =
      classFree || priceMaxParam == null
        ? null
        : (() => {
            const value = Number(priceMaxParam);
            return Number.isFinite(value) && value >= 0 ? value : null;
          })();

    const configuredClassChips = await listDiscoveryClassChips();
    activeClassChipSlug = resolveDiscoveryClassChipSlug(requestedChip, configuredClassChips);
    classChips = await listPopulatedDiscoveryClassChips(city.id, city.slug, configuredClassChips);
    // A stale admin default without public offers must not open an empty
    // category on the bare /classes route. Explicit deep links still work.
    if (!requestedChip && !classChips.some((chip) => chip.slug === activeClassChipSlug)) {
      activeClassChipSlug = "all";
    }
    const chipTitleBySlug = new Map(configuredClassChips.map((chip) => [chip.slug, chip.title]));
    const rawPage = Array.isArray(searchParams.page) ? searchParams.page[0] : searchParams.page;
    const requestedPage = Number(rawPage);
    const classUrlParams = toUrlSearchParams(searchParams);
    const applied = parseAppliedFromUrl(classUrlParams);
    const classesFilters = parseClassesFilters(classUrlParams, applied.format);
    const listing = await getClassesListingPage(city.id, city.slug, {
      page: Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1,
      chipSlug: activeClassChipSlug,
      chipTitleBySlug,
      free: classFree,
      priceMax: classPriceMax,
      audience: await loadClassesAudience(user?.id ?? null, applied.age),
      filters: classesFilters,
    });
    if (listing.page > listing.totalPages && listing.total > 0) notFound();
    discoveryActivities = listing.activities;
    classesFacets = listing.facets;
    classesPagination = { page: listing.page, totalPages: listing.totalPages, total: listing.total };
    if (budgetEnabled && discoveryActivities) {
      let budgetActivities = discoveryActivities;
      if (classPriceMax != null) {
        budgetActivities = await getClassesDiscoveryFeed(city.id, city.slug, {
          chipSlug: activeClassChipSlug,
          chipTitleBySlug,
          free: false,
          priceMax: null,
        });
      }
      const max = computeMaxBudget(budgetActivities);
      if (max) budgetConfig = { max, step: getBudgetStep(max) };
    }
  }

  // For routes intent, load routes data server-side
  let routesData = undefined;
  if (intent === "routes") {
    const dbRoutes = await listPublicRoutesByCity(city.id).catch(() => []);
    const realRoutes: PublicRouteCardModel[] = dbRoutes.map((r) => {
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
    });

    console.log("[API] real data used", {
      endpoint: "city-shell-routes",
      city: city.slug,
      count: realRoutes.length,
    });
    routesData = realRoutes;
  }

  // Navigation to other regions is a separate, opt-in action at the end of the
  // events feed. Only show oblast capitals with currently matching events.
  const alternativeCities = intent === "kuda" && alternativeEventFilters
    ? (await Promise.all(
        (await listPublicCitySelectorOptions())
          .filter((option) => OTHER_REGION_CAPITALS.has(option.slug) && option.slug !== city.slug)
          .map(async (option) => ({
            option,
            count: await countKudaDiscoveryEvents(option.id, option.slug, {
              eventFilters: alternativeEventFilters!,
            }),
          })),
      ))
        .filter(({ count }) => count > 0)
        .map(({ option }) => option)
    : [];

  return (
    <CityDiscoveryShell
      city={citySlug}
      intent={intent}
      birthdayBuilder={isDeferredPublicFeatureEnabled("birthdayBuilder")}
      alternativeCities={alternativeCities}
      listingSearchParams={searchParams}
      routesData={routesData}
      discoveryActivities={discoveryActivities}
      birthdayPagination={birthdayPagination}
      classesPagination={classesPagination}
      classesFacets={classesFacets}
      classChips={classChips}
      activeClassChipSlug={activeClassChipSlug}
      budgetConfig={budgetConfig}
      pageTitleOverride={pageTitleOverride}
      activeOccasions={activeOccasions}
      guest={!user}
      eventLanding={eventLanding}
      blockedLandings={blockedLandings}
      outOfSeason={landing?.outOfSeason}
      kudaListing={kudaListing}
      implicitFilters={implicitFilters}
    />
  );
}
