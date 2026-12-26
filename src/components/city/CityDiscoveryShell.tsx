"use client";

import { cn } from "@/lib/utils";
import { ActiveFiltersLine } from "@/components/discovery/ActiveFiltersLine";
import { ActiveOccasionsProvider } from "@/components/discovery/FestiveOccasion";
import { ListingWhenChips } from "@/components/discovery/ListingWhenChips";
import { isEventDateLanding, type EventLanding } from "@/lib/discovery/eventLandings";
import { useFamilyPersona } from "@/contexts/FamilyPersonaContext";
import { whereToGoTitle } from "@/features/city-home/lib/whereTitle";
import { useEffect, useSyncExternalStore } from "react";
import { Container } from "@/components/ui/Container";
import { RouteCard } from "@/components/routes/RouteCard";
import { DiscoveryActivitiesGrid } from "@/components/discovery/DiscoveryActivitiesGrid";
import type { KudaListingProps } from "@/components/discovery/KudaMasonryListing";
import type { ImplicitListingFilters } from "@/features/filters/discovery/discoveryFilterParams";
import { Intent } from "@/lib/intent";
import { H1 } from "@/components/ui/typography";
import { CityTitle } from "@/components/ui/CityTitle";

/** Заголовок раздела — serif 400/30px; город выделяется курсивом (CityTitle). */
const noSubscribe = () => () => {};
const LANDING_WHEN = { today: " сегодня", tomorrow: " завтра", weekend: " на выходных" } as const;

const DISCOVERY_TITLE_CLASS =
  "px-1 font-serif text-[30px] font-normal leading-[1.1] tracking-[-0.03em]";
import { DISCOVERY_INTENT_CONFIG } from "@/lib/discovery/discoveryIntentConfig";
import { formatCityTitle, getCityLocativePhrase } from "@/lib/city/cityDisplayNames";
import { useDiscoveryFilters } from "@/features/filters/discovery/filters.store";
import { kudaDateRangeTitleSuffix, whenPresetPageTitleSuffix } from "@/features/filters/discovery/whenLabel";
import { ClassesChipBar } from "./ClassesChipBar";
import { ClassesFilterChips } from "./ClassesFilterChips";
import type { ClassesFacets } from "@/server/discovery/classesFilters";
import type { PublicRouteCardModel } from "@/components/routes/types";
import type { ActivityMock } from "@/types/activity";
import type { BudgetConfig } from "./CityShell";
import Link from "next/link";
import { Plus } from "lucide-react";
import { useOptionalDiscoveryBudgetConfig } from "@/features/filters/discovery/discoveryBudgetContext";
import { EventQuickFilters } from "@/components/discovery/EventQuickFilters";
import { MobileFilterButton } from "@/components/mobile/MobileFilterButton";
import { buildScopedEventHref } from "@/lib/city/scopedEventBrowsing";
import { useCity } from "@/contexts/CityContext";
import { CityBirthdayCtaBlock } from "@/features/city-home/components/CityBirthdayCtaBlock";

/** На телефоне заголовок «Куда пойти» — простой, без курсива. */
const KUDA_PHONE_TITLE_CLASS =
  "max-lg:px-0 max-lg:font-sans max-lg:text-[28px] max-lg:font-semibold max-lg:leading-[1.15] max-lg:[&>span]:not-italic max-lg:[&>span]:text-[#141210]";

function BirthdayQuickStartBanner({ city }: { city: string }) {
  return <CityBirthdayCtaBlock href={`/${city}/birthday/make`} />;
}

interface CityDiscoveryShellProps {
  city: string;
  intent: Intent;
  alternativeCities?: Array<{ id: string; slug: string; name: string }>;
  listingSearchParams?: Record<string, string | string[] | undefined>;
  routesData?: PublicRouteCardModel[];
  /** Лента «Куда пойти»: только данные с сервера (БД) */
  discoveryActivities?: ActivityMock[];
  birthdayPagination?: { page: number; totalPages: number; total: number };
  classesPagination?: { page: number; totalPages: number; total: number };
  classesFacets?: ClassesFacets;
  classChips?: Array<{ id: string; title: string; slug: string }>;
  activeClassChipSlug?: string;
  /** Конфигурация бюджетного фильтра; null = фильтр выключен в админке. */
  budgetConfig?: BudgetConfig;
  /** SEO-specific visible heading for dedicated discovery hubs. */
  pageTitleOverride?: string;
  guest?: boolean;
  eventLanding?: EventLanding;
  blockedLandings?: readonly EventLanding[];
  outOfSeason?: boolean;
  /** Active in the period configured by the admin, independent of the chosen event dates. */
  activeOccasions?: Array<{ slug: string; name: string }>;
  /** Afisha («kuda»): server-paginated masonry listing. */
  kudaListing?: KudaListingProps;
  /** Route-implied filters (category hub) — part of the effective client filters. */
  implicitFilters?: ImplicitListingFilters;
}

export function CityDiscoveryShell({
  city,
  intent,
  alternativeCities = [],
  listingSearchParams = {},
  routesData,
  discoveryActivities,
  birthdayPagination,
  classesPagination,
  classesFacets,
  classChips,
  activeClassChipSlug,
  budgetConfig,
  pageTitleOverride,
  guest = false,
  eventLanding,
  blockedLandings,
  outOfSeason,
  activeOccasions = [],
  kudaListing,
  implicitFilters,
}: CityDiscoveryShellProps) {
  const { applied } = useDiscoveryFilters();
  const { citySlug: globalCitySlug } = useCity();
  const budgetCtx = useOptionalDiscoveryBudgetConfig();
  const intentConfig = DISCOVERY_INTENT_CONFIG[intent];
  // Семья известна только в браузере: сервер и первый рендер отдают общий заголовок.
  const hydrated = useSyncExternalStore(noSubscribe, () => true, () => false);
  const family = useFamilyPersona();
  const dateLanding = eventLanding && isEventDateLanding(eventLanding) ? eventLanding : null;
  const pageTitle = intent === "kuda" && hydrated && family?.personas.length && (!eventLanding || dateLanding)
    ? whereToGoTitle(family.personas, family.selectedPersonaIds, getCityLocativePhrase(city),
        dateLanding ? LANDING_WHEN[dateLanding] : kudaDateRangeTitleSuffix(applied))
    : (pageTitleOverride ?? formatCityTitle(intentConfig.titleTemplate, city)) +
      (eventLanding ? "" : intent === "kuda" ? kudaDateRangeTitleSuffix(applied) : whenPresetPageTitleSuffix(applied));

  /** Мобильная (< lg) кнопка ⚙ фильтров справа от заголовка раздела. */
  const filterButton = intentConfig.hasFilters ? (
    <div className="shrink-0 lg:hidden">
      <MobileFilterButton intent={intent} />
    </div>
  ) : null;

  useEffect(() => {
    budgetCtx?.setBudgetConfig(budgetConfig ?? null);
    return () => {
      budgetCtx?.setBudgetConfig(null);
    };
  }, [budgetConfig, budgetCtx]);

  // ── Routes intent ──────────────────────────────────────────────────────────
  if (intent === "routes") {
    const routes = routesData ?? [];

    return (
      <main className="min-h-screen bg-white pb-20">
        <Container className="pt-6 space-y-6">
          <div className="flex items-start justify-between">
            <H1 className={DISCOVERY_TITLE_CLASS}><CityTitle title={pageTitle} citySlug={city} /></H1>
            <div className="flex shrink-0 items-center gap-2">
              {filterButton}
              <Link
                href="/routes/new"
                className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-neutral-900 text-white text-sm font-semibold hover:bg-neutral-700 transition-colors shrink-0"
              >
                <Plus className="w-4 h-4" />
                Создать
              </Link>
            </div>
          </div>

          {routes.length === 0 && (
            <p className="text-sm text-neutral-400 px-1">
              Маршрутов пока нет — будьте первым!
            </p>
          )}

          {routes.length > 0 && (
            <div className="grid gap-6 grid-cols-2 md:grid-cols-4">
              {routes.map((route) => (
                <RouteCard key={route.id} route={route} />
              ))}
            </div>
          )}
        </Container>
      </main>
    );
  }

  // ── Birthday: CTA block + approved party offers ───────────────────────────────────────
  if (intent === "birthday") {
    return (
      <main className="min-h-screen bg-white pb-20">
        <Container className="pt-10 space-y-6">
          <div className="flex items-start justify-between gap-3">
            <H1 className={DISCOVERY_TITLE_CLASS}><CityTitle title={pageTitle} citySlug={city} /></H1>
            {filterButton}
          </div>

          <BirthdayQuickStartBanner city={city} />
          <DiscoveryActivitiesGrid
            listingCitySlug={city}
            activities={discoveryActivities ?? []}
            coverRatio="1/1"
            emptyTitle="Пока нет предложений для праздника"
            emptyDescription="В этом городе пока нет опубликованных услуг и пакетов для праздников. Собрать свой праздник можно в конструкторе выше."
          />
          {birthdayPagination && birthdayPagination.totalPages > 1 ? (
            <nav aria-label="Страницы предложений для праздника" className="flex flex-wrap items-center justify-center gap-3 pt-4">
              {birthdayPagination.page > 1 ? (
                <Link className="rounded-full border px-5 py-2 text-sm" href={birthdayPagination.page === 2 ? `/${city}/birthday` : `/${city}/birthday?page=${birthdayPagination.page - 1}`}>
                  Назад
                </Link>
              ) : null}
              <span className="text-sm text-muted-foreground">Страница {birthdayPagination.page} из {birthdayPagination.totalPages}</span>
              {birthdayPagination.page < birthdayPagination.totalPages ? (
                <Link className="rounded-full border px-5 py-2 text-sm" href={`/${city}/birthday?page=${birthdayPagination.page + 1}`}>
                  Далее
                </Link>
              ) : null}
            </nav>
          ) : null}
        </Container>
      </main>
    );
  }

  // ── Default: activities ────────────────────────────────────────────────────
  return (
    <main className="min-h-screen bg-white pb-20">
      <Container className={cn("pt-10 space-y-6", intent === "kuda" && "max-lg:space-y-4 max-lg:px-6 max-lg:pt-2")}>
        <div className="flex items-center justify-between gap-3">
          <H1 className={cn(DISCOVERY_TITLE_CLASS, intent === "kuda" && KUDA_PHONE_TITLE_CLASS)}><CityTitle title={pageTitle} citySlug={city} /></H1>
          {filterButton}
        </div>
        {intent === "kuda" ? (
          <>
            <div className="space-y-3 lg:hidden">
              <ActiveOccasionsProvider occasions={activeOccasions}>
                <ListingWhenChips />
              </ActiveOccasionsProvider>
              <ActiveFiltersLine city={city} />
            </div>
            {/* Ссылки «сегодня / выходные» остаются в HTML и на телефоне; выбор там — в окне фильтров. */}
            <div className="max-lg:hidden">
              <EventQuickFilters city={city} guest={guest} activeOccasions={activeOccasions} blockedLandings={blockedLandings} />
            </div>
          </>
        ) : null}
        {intent === "classes" && classChips && classChips.length > 0 && activeClassChipSlug ? (
          <ClassesChipBar chips={classChips} activeChipSlug={activeClassChipSlug} />
        ) : null}
        {intent === "classes" && classesFacets ? <ClassesFilterChips facets={classesFacets} /> : null}
        <DiscoveryActivitiesGrid
          listingCitySlug={city}
          activities={discoveryActivities ?? []}
          kudaListing={intent === "kuda" ? kudaListing : undefined}
          implicitFilters={implicitFilters}
          coverRatio={intent === "classes" ? "1/1" : undefined}
          emptyTitle={
            intent === "classes"
              ? "Пока нет занятий по вашему запросу"
              : outOfSeason ? "Новогодняя афиша вне сезона" : undefined
          }
          emptyDescription={outOfSeason ? "Новогодняя подборка появится с началом сезона. Пока можно посмотреть ближайшие семейные события." : undefined}
        />
        {intent === "classes" && classesPagination && classesPagination.totalPages > 1 ? (
          <nav aria-label="Страницы занятий" className="flex flex-wrap items-center justify-center gap-3 pt-4">
            {classesPagination.page > 1 ? (
              <Link className="rounded-full border px-5 py-2 text-sm" href={`?${new URLSearchParams({ ...Object.fromEntries(Object.entries(listingSearchParams).map(([key, value]) => [key, Array.isArray(value) ? value[0] ?? "" : value ?? ""])), page: String(classesPagination.page - 1) }).toString()}`}>Назад</Link>
            ) : null}
            <span className="text-sm text-muted-foreground">Страница {classesPagination.page} из {classesPagination.totalPages}</span>
            {classesPagination.page < classesPagination.totalPages ? (
              <Link className="rounded-full border px-5 py-2 text-sm" href={`?${new URLSearchParams({ ...Object.fromEntries(Object.entries(listingSearchParams).map(([key, value]) => [key, Array.isArray(value) ? value[0] ?? "" : value ?? ""])), page: String(classesPagination.page + 1) }).toString()}`}>Далее</Link>
            ) : null}
          </nav>
        ) : null}
        {intent === "kuda" && city !== globalCitySlug && (
          <Link href={`/${globalCitySlug}/events`} className="inline-flex text-sm font-medium text-primary hover:underline">
            Вернуться к событиям в своём городе
          </Link>
        )}
        {intent === "kuda" && alternativeCities.length > 0 && (
          <section aria-label="Другие города" className="rounded-3xl border border-border bg-muted/30 p-5 sm:p-7">
            <h2 className="text-xl font-semibold">Посмотреть события в других городах</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Откройте афишу другого региона — ваш основной город не изменится.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {alternativeCities.map((option) => {
                return (
                  <Link
                    key={option.id}
                    href={buildScopedEventHref(option.slug, listingSearchParams)}
                    className="rounded-full border border-border bg-background px-4 py-2 text-sm font-medium transition-colors hover:border-primary hover:text-primary"
                  >
                    {option.name}
                  </Link>
                );
              })}
            </div>
          </section>
        )}
      </Container>
    </main>
  );
}
