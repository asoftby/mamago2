"use client";

import { forWhomTitle } from "../lib/whereTitle";
import { Fragment, useMemo } from "react";
import { EventCard, activityMockToEventCard, EVENT_CARD_SHELL, HOME_CARD_IMAGE_SIZES, HOME_CARD_SHELL } from "@/components/events";
import { OfferCard } from "@/components/offers/OfferCard";
import { classCardProps } from "@/components/offers/classCardProps";
import { HomeHeading } from "./HomeHeading";
import { SectionArrowLink } from "./SectionArrowLink";
import { RouteCard } from "@/components/routes/RouteCard";
import { CityHomeSection } from "@/features/city-home/components/CityHomeSection";
import { HorizontalCardRow } from "@/features/city-home/components/HorizontalCardRow";
import { allLinkAccessibleName } from "@/features/city-home/components/CityHomeAllLink";
import { useCity } from "@/contexts/CityContext";
import { useFamilyPersona } from "@/contexts/FamilyPersonaContext";
import { getCityLocativePhrase, getCityNominativeName } from "@/lib/city/cityDisplayNames";
import { formatRuShortDayMonth, formatRuShortDayMonthRange } from "@/lib/formatters/date";
import { formatCardAge } from "@/lib/discovery/formatCardAge";
import type { ActivityMock } from "@/types/activity";
import type { PublicRouteCardModel } from "@/components/routes/types";
import { AnalyticsCardViewTracker } from "@/components/analytics/AnalyticsCardViewTracker";
import { useDiscoveryFilters } from "@/features/filters/discovery/filters.store";
import {
  buildAudienceLabel,
  buildMainTitle,
} from "@/features/city-home/lib/audiencePersonalization";
import { rankHomeByAudience, homeAudienceSections } from "@/features/city-home/lib/rankHomeByAudience";
import { HomeSectionQuickChips } from "@/features/city-home/components/HomeSectionQuickChips";

const cardShell = EVENT_CARD_SHELL;
const kudaCardShell = EVENT_CARD_SHELL;
const HOME_PERSONALIZED_PREVIEW_TAKE = 8;
/** Оболочка ширины карточки статьи — тот же ритм, что у ленты «Куда», но 5 карточек в ряду на desktop. */
function buildKudaSectionTitle(input: {
  citySlug: string;
  whenPreset: "TODAY" | "TOMORROW" | "WEEKEND" | null;
  dateFrom: string | null;
  dateTo: string | null;
}): string {
  const cityPart = getCityLocativePhrase(input.citySlug);

  if (input.whenPreset === "TODAY") {
    return `Куда пойти сегодня ${cityPart}`;
  }

  if (input.whenPreset === "TOMORROW") {
    return `Куда пойти завтра ${cityPart}`;
  }

  if (input.whenPreset === "WEEKEND") {
    return `Куда пойти на выходных ${cityPart}`;
  }

  if (input.dateFrom && input.dateTo) {
    const range = formatRuShortDayMonthRange(input.dateFrom, input.dateTo);
    return range ? `Куда пойти ${range} ${cityPart}` : `Куда пойти ${cityPart}`;
  }

  if (input.dateFrom) {
    const dateLabel = formatRuShortDayMonth(input.dateFrom);
    return dateLabel ? `Куда пойти ${dateLabel} ${cityPart}` : `Куда пойти ${cityPart}`;
  }

  return `Куда пойти ${cityPart}`;
}

export function CityHomeKudaSection({ activities }: { activities: ActivityMock[] }) {
  const { appendCityQuery, citySlug } = useCity();
  const { applied } = useDiscoveryFilters();
  const family = useFamilyPersona();
  const baseTitle = buildKudaSectionTitle({
    citySlug,
    whenPreset: applied.whenPreset,
    dateFrom: applied.dateFrom,
    dateTo: applied.dateTo,
  });
  const audienceLabel = buildAudienceLabel({
    selectedPersonaIds: family?.selectedPersonaIds ?? [],
    personas: family?.personas ?? [],
  });
  const title = buildMainTitle({
    baseTitle,
    audienceLabel,
  });
  const preview = useMemo(
    () =>
      rankHomeByAudience(activities, {
        personas: family?.personas ?? [],
        selectedPersonaIds: family?.selectedPersonaIds ?? [],
        manualAgeRanges: applied.age,
      }, activity => ({ ageFrom: activity.ageFrom, ageTo: activity.ageTo, agePolicy: activity.agePolicy }))
        .slice(0, HOME_PERSONALIZED_PREVIEW_TAKE),
    [activities, family?.personas, family?.selectedPersonaIds, applied.age],
  );

  const eventsHref = appendCityQuery(`/${citySlug}/events`);
  const eventsLabel = "[все события]";

  if (preview.length === 0) {
    return (
      <CityHomeSection
        className="pt-[5px]" innerClassName="pt-[10px]"
        title={title}
        titleCitySlug={citySlug}
        actionLabel={eventsLabel}
        actionHref={eventsHref}
        actionInlineText
      >
        <p className="text-sm text-neutral-500 px-1 py-2 leading-relaxed">
          Пока нет опубликованных событий — загляните позже в раздел «Куда пойти».
        </p>
      </CityHomeSection>
    );
  }

  return (
    <CityHomeSection
      className="pt-[5px]" innerClassName="pt-[10px]"
      title={title}
      titleCitySlug={citySlug}
      hideHeader
    >
      <HorizontalCardRow
        headerTitle={<HomeHeading>{title}</HomeHeading>}
        navLeading={<SectionArrowLink href={eventsHref} label={allLinkAccessibleName(eventsLabel)} />}
      >
        {preview.map((activity, index) => (
          <div key={activity.id} className={kudaCardShell}>
            <AnalyticsCardViewTracker entityType="EVENT" entityId={activity.id} vertical="CITY" citySlug={citySlug}
              threshold={0.5} dwellMs={1000}
              meta={{ section: "afisha", isPromoted: activity.isPromoted ?? false, crossRegionReason: activity.crossRegionReason ?? null, exposureId: activity.exposureId ?? null }}>
              <EventCard
                {...activityMockToEventCard(activity, citySlug)}
                imagePriority={index < 4}
              />
            </AnalyticsCardViewTracker>
          </div>
        ))}
      </HorizontalCardRow>
    </CityHomeSection>
  );
}

export function CityHomeClassesSection({
  cityName,
  activities,
  classChips,
  mode,
}: {
  cityName: string;
  activities: ActivityMock[];
  classChips: Array<{ slug: string; title: string }>;
  mode: "local" | "nearby" | "empty";
}) {
  const { appendCityQuery, citySlug } = useCity();
  const family = useFamilyPersona();
  const { applied } = useDiscoveryFilters();
  const sections = useMemo(() => homeAudienceSections(activities, {
    personas: family?.personas ?? [], selectedPersonaIds: family?.selectedPersonaIds ?? [],
    manualAgeRanges: applied.age,
  }, activity => ({ ageFrom: activity.ageFrom, ageTo: activity.ageTo, agePolicy: activity.agePolicy })),
  [activities, family?.personas, family?.selectedPersonaIds, applied.age]);
  const preview = [...sections.primary, ...sections.alternatives].slice(0, 12);

  if (mode === "empty" || preview.length === 0) {
    return null;
  }

  const title = mode !== "local" ? "Занятия рядом"
    : forWhomTitle("Занятия", family?.personas ?? [], family?.selectedPersonaIds ?? [], getCityLocativePhrase(citySlug))
      ?? `Занятия для детей ${getCityLocativePhrase(citySlug)}`;

  return (
    <CityHomeSection
      title={title}
      subtitle={
        mode === "nearby" ? `В ${cityName} пока немного вариантов — посмотрите рядом` : undefined
      }
      hideHeader
    >
      <HorizontalCardRow
        headerTitle={<HomeHeading>{title}</HomeHeading>}
        underHeader={<HomeSectionQuickChips label="Категории занятий" chips={classChips.map(chip => ({ label: chip.title, href: `/${citySlug}/classes/${chip.slug}` }))} />}
        navLeading={
          <SectionArrowLink href={appendCityQuery(`/${citySlug}/classes`)} label="Все занятия" />
        }
      >
        {preview.map((activity) => {
          return (
            <Fragment key={activity.id}>
            <div className={HOME_CARD_SHELL}>
              <AnalyticsCardViewTracker
                entityType="OFFER"
                entityId={activity.id}
                vertical="CITY"
                citySlug={activity.citySlug ?? citySlug}
                meta={{ section: "classes", isPromoted: activity.isPromoted ?? false, crossRegionReason: activity.crossRegionReason ?? null, exposureId: activity.exposureId ?? null }}
              >
                <OfferCard {...classCardProps(activity, citySlug)} coverRatio="1/1" imageSizes={HOME_CARD_IMAGE_SIZES} />
              </AnalyticsCardViewTracker>
              {activity.citySlug && activity.citySlug !== citySlug && <p className="pt-2 text-xs text-muted-foreground">
                {getCityNominativeName(activity.citySlug)}
              </p>}
            </div>
            </Fragment>
          );
        })}
      </HorizontalCardRow>
    </CityHomeSection>
  );
}

export function CityHomeRoutesSection({
  routes,
  mode,
}: {
  routes: PublicRouteCardModel[];
  mode: "local" | "nearby" | "empty";
}) {
  const { appendCityQuery, citySlug } = useCity();
  const family = useFamilyPersona();
  const { applied } = useDiscoveryFilters();
  const sections = useMemo(() => homeAudienceSections(routes, {
    personas: family?.personas ?? [], selectedPersonaIds: family?.selectedPersonaIds ?? [],
    manualAgeRanges: applied.age,
  }, route => ({ ageFrom: null, ageTo: null, ageTags: route.ageTags })),
  [routes, family?.personas, family?.selectedPersonaIds, applied.age]);
  const preview = [...sections.primary, ...sections.alternatives].slice(0, 12);

  if (mode === "empty" || preview.length === 0) {
    return null;
  }

  return (
    <CityHomeSection
      title={mode === "local" ? `Маршруты ${getCityLocativePhrase(citySlug)}` : "Маршруты рядом"}
      subtitle={mode === "nearby" ? "Подобрали маршруты недалеко от вас" : undefined}
      hideHeader
    >
      <HorizontalCardRow
        headerTitle={<HomeHeading>{mode === "local" ? `Маршруты ${getCityLocativePhrase(citySlug)}` : "Маршруты рядом"}</HomeHeading>}
        navLeading={
          <SectionArrowLink href={appendCityQuery(`/${citySlug}/routes`)} label="Все маршруты" />
        }
      >
        {preview.map((route) => (
          <Fragment key={route.id}>
          <div className={cardShell}>
            <RouteCard route={route} homeCard />
          </div>
          </Fragment>
        ))}
      </HorizontalCardRow>
    </CityHomeSection>
  );
}
