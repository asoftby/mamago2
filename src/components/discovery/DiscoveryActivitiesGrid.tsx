"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { isScopedEventBrowsing } from "@/lib/city/scopedEventBrowsing";
import { getCityNominativeName } from "@/lib/city/cityDisplayNames";
import { EventCard, EVENT_LISTING_IMAGE_SIZES, activityMockToEventCard } from "@/components/events";
import { KudaMasonryListing, type KudaListingProps } from "@/components/discovery/KudaMasonryListing";
import { OrderedMasonryGrid } from "@/components/ideas/OrderedMasonryGrid";
import {
  discoveryFiltersSignature,
  withImplicitListingFilters,
  type ImplicitListingFilters,
} from "@/features/filters/discovery/discoveryFilterParams";
import { OfferCard } from "@/components/offers/OfferCard";
import type { ClassQuickViewTarget } from "@/components/offers/class-card/ClassQuickView";
import { AnalyticsCardViewTracker } from "@/components/analytics/AnalyticsCardViewTracker";
import {
  useDiscoveryFilters,
  type DiscoveryFilters,
} from "@/features/filters/discovery/filters.store";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { postProductTelemetryEvent } from "@/lib/analytics/client";
import { partitionDiscoveryFeed } from "@/lib/discovery/partitionDiscoveryFeed";
import { formatRuShortDayMonthRange } from "@/lib/formatters/date";
import { formatPublicCardPrice } from "@/domain/pricing/publicCardPrice";
import type { ActivityMock } from "@/types/activity";
import { cn } from "@/lib/utils";
import { SearchIcon } from "@/components/icons/solar";
import { Button } from "@/components/ui/button";
import { useOptionalCity } from "@/contexts/CityContext";
import { useFamilyPersona } from "@/contexts/FamilyPersonaContext";
import { DEFAULT_CITY_SLUG } from "@/lib/city/resolveCityContext";
import { getActivityFormatLabel } from "@/domain/activities/activity-format";
import { publicActivityPath } from "@/lib/business/eventPublicLink";
import { formatCardAge } from "@/lib/discovery/formatCardAge";
// NOTE: formatRuShortDayMonthRange, getActivityFormatLabel, publicActivityPath
// are still used by the OfferCard branch below — do not remove.

// Карточка нужна только после клика: в основной бандл каталога не входит.
const ClassQuickView = dynamic(() => import("@/components/offers/class-card/ClassQuickView").then((module) => module.ClassQuickView), { ssr: false });

type DiscoveryActivitiesGridProps = {
  activities: ActivityMock[];
  listingCitySlug?: string;
  className?: string;
  /** Соотношение обложки `ActivityCard` (по умолчанию 4/5, для «Занятия» — 1/1) */
  coverRatio?: string;
  emptyTitle?: string;
  emptyDescription?: string;
  /**
   * Afisha («Куда пойти»): server-paginated, server-partitioned listing rendered
   * as ordered masonry with infinite scroll. When set, `activities` is ignored.
   */
  kudaListing?: KudaListingProps;
  /** Route-implied filters (category hub); merged into the effective filters. */
  implicitFilters?: ImplicitListingFilters;
};

function filtersSignature(f: DiscoveryFilters): string {
  return JSON.stringify({
    df: f.dateFrom,
    dt: f.dateTo,
    wp: f.whenPreset,
    age: f.age,
    categories: f.categories,
    genres: f.genres,
    occasion: f.occasionSlug ?? null,
    format: f.format,
    metro: f.metro,
    district: f.district,
    nearby: f.nearby,
    free: f.free,
    priceMin: f.priceMin,
    priceMax: f.priceMax,
    adultOnly: f.adultOnly,
  });
}

function masonrySkeletonAspect(index: number): string {
  const variants = [
    "aspect-[4/5]",
    "aspect-[3/4]",
    "aspect-[5/7]",
    "aspect-[4/6]",
  ];
  return variants[index % variants.length] ?? "aspect-[4/5]";
}

export function DiscoveryActivitiesGrid({
  activities,
  listingCitySlug,
  className,
  coverRatio,
  emptyTitle = "Пока нет событий по вашему запросу",
  emptyDescription,
  kudaListing,
  implicitFilters,
}: DiscoveryActivitiesGridProps) {
  const cityCtx = useOptionalCity();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const scopedEvents = isScopedEventBrowsing(pathname, searchParams.get("explore"));
  const citySlug = listingCitySlug ?? cityCtx?.citySlug ?? DEFAULT_CITY_SLUG;
  const ratio = coverRatio ?? "4/5";
  const { applied, actions, derived } = useDiscoveryFilters();
  const family = useFamilyPersona();
  const [quickView, setQuickView] = useState<ClassQuickViewTarget | null>(null);
  const debounced = useDebouncedValue(applied, 400);
  const appliedFilterSummary = filtersSignature(applied);
  const filterSummary = filtersSignature(debounced);
  // Afisha: pending until the server render for the applied URL arrives.
  const isPending = kudaListing
    ? discoveryFiltersSignature(withImplicitListingFilters(applied, implicitFilters)) !== kudaListing.filtersSignature
    : appliedFilterSummary !== filterSummary;
  const previousFilterSummaryRef = useRef<string | null>(null);

  useEffect(() => {
    const previous = previousFilterSummaryRef.current;
    previousFilterSummaryRef.current = filterSummary;

    // Initial state is context, not an explicit user filter action.
    if (previous === null || previous === filterSummary) return;

    void postProductTelemetryEvent({
      eventType: "FILTER_APPLY",
      vertical: "CITY",
      citySlug,
      meta: {
        source: "listing",
        section: "afisha",
        filterSummary,
      },
    });
  }, [citySlug, filterSummary]);

  const { primary, secondary, secondaryHeading } = useMemo(
    () =>
      partitionDiscoveryFeed(debounced, kudaListing ? [] : activities, {
        personas: family?.personas ?? [],
        selectedPersonaIds: family?.selectedPersonaIds ?? [],
      }),
    [debounced, activities, kudaListing, family?.personas, family?.selectedPersonaIds],
  );

  const renderCard = (
    activity: (typeof activities)[number],
    position: number,
    feedBucket: "primary" | "secondary",
  ) => (
    <AnalyticsCardViewTracker
            threshold={0.5}
            dwellMs={1000}
      key={activity.id}
      entityType={activity.analyticsEntityType ?? "EVENT"}
      entityId={activity.id}
      vertical="CITY"
      citySlug={citySlug}
      meta={{
        isPromoted: activity.isPromoted ?? false,
        crossRegionReason: activity.crossRegionReason ?? null,
        exposureId: activity.exposureId ?? null,
        section: activity.analyticsEntityType === "OFFER" ? "offers" : "afisha",
        position,
        filterSummary,
        feedBucket,
        format: activity.format ?? null,
        ageFrom: activity.ageFrom,
        ageTo: activity.ageTo,
        priceMin: activity.priceMin ?? null,
        priceMax: activity.priceMax ?? null,
        discoveryIntent: activity.discoveryIntent ?? null,
      }}
    >
      {activity.analyticsEntityType === "OFFER" ? (
        <OfferCard
          rating={activity.rating}
          reviewsCount={activity.reviewsCount}
                  isPromoted={activity.isPromoted}
          id={activity.id}
          title={activity.title}
          href={
            activity.href ??
            publicActivityPath(activity.id, activity.citySlug ?? citySlug, activity.slug)
          }
          onOpen={activity.discoveryIntent === "classes" ? () => setQuickView({
            id: activity.id,
            title: activity.title,
            href: activity.href ?? publicActivityPath(activity.id, activity.citySlug ?? citySlug, activity.slug),
          }) : undefined}
          imageUrl={activity.image}
          categoryLabel={[
            activity.badge || null,
            // «Офлайн» — обычный случай, на карточке отмечаем только онлайн.
            activity.format === "ONLINE" ? getActivityFormatLabel(activity.format) : null,
          ]
            .filter(Boolean)
            .join(" · ") || undefined}
          dateLabel={[
            formatCardAge(activity.ageFrom, activity.ageTo) ?? null,
            activity.dateStart
              ? formatRuShortDayMonthRange(activity.dateStart, activity.dateEnd ?? null)
              : null,
          ]
            .filter(Boolean)
            .join(" · ") || undefined}
          priceLabel={
            formatPublicCardPrice({ priceMode: activity.priceMode, priceFrom: activity.priceMin, priceTo: activity.priceMax, currency: activity.currency }) ?? undefined
          }
          saveDateISO={activity.dateStart ?? null}
          saveDateEndISO={activity.dateEnd ?? null}
          imagePriority={feedBucket === "primary" && position <= 4}
        />
      ) : (
        <EventCard
          {...activityMockToEventCard(activity, citySlug)}
          framing="poster"
          imageSizes={EVENT_LISTING_IMAGE_SIZES}
          metaLabel={(() => {
            const meta = activityMockToEventCard(activity, citySlug).metaLabel;
            const location = activity.citySlug && activity.citySlug !== citySlug
              ? getCityNominativeName(activity.citySlug)
              : null;
            return [meta, location].filter(Boolean).join(" · ") || undefined;
          })()}
          href={(() => {
            const href = activityMockToEventCard(activity, citySlug).href;
            return scopedEvents ? `${href}${href.includes("?") ? "&" : "?"}explore=1` : href;
          })()}
          imagePriority={feedBucket === "primary" && position <= 4}
        />
      )}
    </AnalyticsCardViewTracker>
  );

  const showEmpty = kudaListing
    ? !isPending && kudaListing.total === 0
    : !isPending && primary.length === 0 && secondary.length === 0;

  return (
    <div className={cn("space-y-8", className)}>
      {quickView ? <ClassQuickView key={quickView.id} target={quickView} citySlug={citySlug} onClose={() => setQuickView(null)} /> : null}
      {showEmpty && (
        <div className="flex flex-col items-center rounded-[24px] bg-[#F6F1E9]/50 px-6 py-9 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-white text-[#EF8759]">
            <SearchIcon className="h-7 w-7" />
          </span>
          <p className="mt-4 text-[14px] font-normal leading-snug text-[#6F675F]">
            {emptyTitle}
          </p>
          {emptyDescription && (
            <p className="mt-2 max-w-md text-[15px] leading-relaxed text-[#6F675F]">
              {emptyDescription}
            </p>
          )}
          <Button
            type="button"
            className="mt-6 h-12 rounded-full border border-[#EF8759] bg-white px-7 text-[15px] font-semibold text-[#EF8759] shadow-none hover:bg-[#FFE8DC] hover:text-[#EF8759]"
            onClick={() => actions.resetAll()}
          >
            {derived.isDirty ? "Сбросить фильтры" : "Показать все"}
          </Button>
        </div>
      )}

      {kudaListing && !showEmpty && (
        isPending ? (
          <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 sm:gap-6 lg:grid-cols-4 lg:gap-8" aria-hidden>
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className={cn("overflow-hidden rounded-[18px] bg-neutral-100 animate-pulse", masonrySkeletonAspect(i))} />
            ))}
          </div>
        ) : (
          <KudaMasonryListing
            listing={kudaListing}
            citySlug={citySlug}
            filterSummary={filterSummary}
            implicitFilters={implicitFilters}
          />
        )
      )}

      {!kudaListing && !showEmpty && (
        isPending ? (
          <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 sm:gap-6 lg:grid-cols-4 lg:gap-8" aria-hidden>
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className={cn("overflow-hidden rounded-[18px] bg-neutral-100 animate-pulse", ratio === "1/1" ? "aspect-square" : masonrySkeletonAspect(i))} />
            ))}
          </div>
        ) : (
          <OrderedMasonryGrid
            items={primary.map((activity, index) => ({
              key: activity.id,
              ratio: activity.analyticsEntityType === "OFFER" ? 5 / 4 : ratio === "1/1" ? 1 : 5 / 4,
              content: renderCard(activity, index + 1, "primary"),
            }))}
          />
        )
      )}

      {!kudaListing && !isPending && !showEmpty && secondary.length > 0 && secondaryHeading && (
        <div className="space-y-4">
          <h2 className="px-1 text-[15px] font-semibold text-muted-foreground">{secondaryHeading}</h2>
          <OrderedMasonryGrid
            items={secondary.map((activity, index) => ({
              key: activity.id,
              ratio: activity.analyticsEntityType === "OFFER" ? 5 / 4 : ratio === "1/1" ? 1 : 5 / 4,
              content: renderCard(activity, primary.length + index + 1, "secondary"),
            }))}
          />
        </div>
      )}
    </div>
  );
}
