"use client";

import type { EventLanding } from "@/lib/discovery/eventLandings";
import { useEffect } from "react";
import { Container } from "@/components/ui/Container";
import { RouteCard } from "@/components/routes/RouteCard";
import { DiscoveryActivitiesGrid } from "@/components/discovery/DiscoveryActivitiesGrid";
import type { KudaListingProps } from "@/components/discovery/KudaMasonryListing";
import type { ImplicitListingFilters } from "@/features/filters/discovery/discoveryFilterParams";
import { Intent } from "@/lib/intent";
import { H1 } from "@/components/ui/typography";
import { CityTitle } from "@/components/ui/CityTitle";

/** Заголовок раздела — serif 400/30px; город выделяется курсивом (CityTitle). */
const DISCOVERY_TITLE_CLASS =
  "px-1 font-serif text-[30px] font-normal leading-[1.1] tracking-[-0.03em]";
import { DISCOVERY_INTENT_CONFIG } from "@/lib/discovery/discoveryIntentConfig";
import { formatCityTitle } from "@/lib/city/cityDisplayNames";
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

function BirthdayQuickStartBanner({ city }: { city: string }) {
  return (
    <div className="relative overflow-hidden rounded-3xl border border-[#F2D5C4] bg-[#FFF5F0] px-5 py-5 shadow-sm sm:px-6">
      {/* Phone: icon and text on one row, the button full width below; wide screens keep one row. */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-4 sm:flex-nowrap sm:justify-between sm:gap-6">
        {/* Icon */}
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white shadow-sm">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <rect x="4" y="12" width="16" height="9" rx="1.5" fill="#EF8759"/>
            <rect x="5" y="14" width="14" height="1" rx="0.5" fill="white" opacity="0.4"/>
            <rect x="5" y="17" width="14" height="1" rx="0.5" fill="white" opacity="0.4"/>
            <path d="M8 12V10C8 9.5 8 8 8 8C8 8 8.5 6 10 6C10 6 10 7 10 8V12" stroke="#EF8759" strokeWidth="1.5" strokeLinecap="round"/>
            <path d="M12 12V8C12 7 12 6 12 6C12 6 12.5 4 14 4C14 4 14 5 14 6V12" stroke="#EF8759" strokeWidth="1.5" strokeLinecap="round"/>
            <path d="M16 12V10C16 9.5 16 8 16 8C16 8 16.5 6 18 6C18 6 18 7 18 8V12" stroke="#EF8759" strokeWidth="1.5" strokeLinecap="round"/>
            <circle cx="10" cy="5" r="1" fill="#FFD700"/>
            <circle cx="14" cy="3" r="1" fill="#FFD700"/>
            <circle cx="18" cy="5" r="1" fill="#FFD700"/>
          </svg>
        </div>

        {/* Content */}
        <div className="min-w-0 flex-1 basis-48">
          <h2 className="text-base font-semibold leading-tight text-neutral-900">
            Организовать День Рождения за <span className="text-[#EF8759]">10 минут</span>
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-neutral-600">
            Площадка, анимация, торт, декор и другие штуковины — в одном конструкторе легко и просто
          </p>
        </div>

        {/* CTA Button */}
        <Link
          href={`/${city}/birthday/make`}
          className="group inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-2 rounded-full bg-[#EF8759] px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-primary-hover hover:shadow-md sm:w-auto"
        >
          Собрать праздник
          <svg 
            width="16" 
            height="16" 
            viewBox="0 0 16 16" 
            fill="none" 
            className="transition-transform group-hover:translate-x-0.5"
          >
            <path 
              d="M6 3L11 8L6 13" 
              stroke="currentColor" 
              strokeWidth="2" 
              strokeLinecap="round" 
              strokeLinejoin="round"
            />
          </svg>
        </Link>
      </div>
    </div>
  );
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
  const pageTitle =
    (pageTitleOverride ?? formatCityTitle(intentConfig.titleTemplate, city)) +
    (eventLanding ? "" : intent === "kuda" ? kudaDateRangeTitleSuffix(applied) : whenPresetPageTitleSuffix(applied));

  /** Мобильная (< lg) кнопка ⚙ фильтров справа от заголовка раздела. */
  const filterButton = intentConfig.hasFilters ? (
    <div className="shrink-0 lg:hidden">
      <MobileFilterButton intent={intent} className="h-11 w-11" />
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
      <Container className="pt-10 space-y-6">
        <div className="flex items-center justify-between gap-3">
          <H1 className={DISCOVERY_TITLE_CLASS}><CityTitle title={pageTitle} citySlug={city} /></H1>
          {filterButton}
        </div>
        {intent === "kuda" ? <EventQuickFilters city={city} guest={guest} activeOccasions={activeOccasions} blockedLandings={blockedLandings} /> : null}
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
          emptyDescription={
            intent === "classes"
              ? "В этом городе пока нет подходящих опубликованных предложений — или стоит ослабить фильтры."
              : outOfSeason
                ? "Новогодняя подборка появится с началом сезона. Пока можно посмотреть ближайшие семейные события."
                : eventLanding ? "Подходящих предстоящих событий пока нет. В общей афише можно выбрать другую дату." : undefined
          }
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
