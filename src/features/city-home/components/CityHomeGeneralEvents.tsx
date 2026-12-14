"use client";

import type { EventLanding } from "@/lib/discovery/eventLandings";

import { useMemo } from "react";
import { AnalyticsCardViewTracker } from "@/components/analytics/AnalyticsCardViewTracker";
import { EventCard, activityMockToEventCard, EVENT_CARD_SHELL } from "@/components/events";
import { CityHomeSection } from "./CityHomeSection";
import { HomeEventsQuickChips } from "./HomeSectionQuickChips";
import { HomeCarouselHeading, CityHomeAllLink } from "./SectionHeader";
import { HorizontalCardRow } from "./HorizontalCardRow";
import { HomeMoreEventsCard } from "./HomeMoreEventsCard";
import { getCityLocativePhrase } from "@/lib/city/cityDisplayNames";
import { useFamilyPersona } from "@/contexts/FamilyPersonaContext";
import { applyPersonaRanking } from "../lib/personaRanking";
import type { ActivityMock } from "@/types/activity";

const MAX_PREVIEW_EVENTS = 10;

/** Guests see the public afisha without age chips, registration prompts or additional filter requests. */
export function CityHomeGeneralEvents({
  activities, citySlug, authenticated = false, blockedLandings,
}: {
  activities: ActivityMock[]; citySlug: string; authenticated?: boolean;
  blockedLandings?: readonly EventLanding[];
  periodLabel?: "На ближайшие 30 дней" | "Ближайшие события";
}) {
  const family = useFamilyPersona();
  const preview = useMemo(() => authenticated
    ? applyPersonaRanking(activities, { personas: family?.personas ?? [],
        selectedPersonaIds: family?.selectedPersonaIds ?? [] })
    : activities, [authenticated, activities, family?.personas, family?.selectedPersonaIds]);
  const catalogHref = "/" + citySlug + "/events";

  return <CityHomeSection
    title={authenticated ? "События, которые подходят вашей семье" : "Куда пойти с ребёнком " + getCityLocativePhrase(citySlug)}
    hideHeader>
    <HorizontalCardRow
      headerTitle={<HomeCarouselHeading title={authenticated ? "События, которые подходят вашей семье" : "Куда пойти с ребёнком " + getCityLocativePhrase(citySlug)}  />}
      navLeading={<CityHomeAllLink href={catalogHref} label="[все события]" />}
      underHeader={<>
        <HomeEventsQuickChips citySlug={citySlug} blockedLandings={blockedLandings} />
    {!preview.length && <p role="status" className="py-6 text-sm text-muted-foreground">Событий пока нет.</p>}
      </>}
    >
      {preview.slice(0, MAX_PREVIEW_EVENTS).map((activity, index) => (
        <div key={activity.id} className={EVENT_CARD_SHELL + " flex flex-col"}>
          <AnalyticsCardViewTracker entityType="EVENT" entityId={activity.id} vertical="CITY" citySlug={citySlug}
            threshold={0.5} dwellMs={1000} meta={{ section: "afisha", exposureId: activity.exposureId ?? null }}>
            <EventCard {...activityMockToEventCard(activity, citySlug)} framing="fixed" coverRatio="2/3" coverFit="cover"
              className="h-full" imagePriority={index < 2} />
          </AnalyticsCardViewTracker>
        </div>
      ))}
      {preview.length > 0 && <HomeMoreEventsCard href={catalogHref} />}
    </HorizontalCardRow>
  </CityHomeSection>;
}
