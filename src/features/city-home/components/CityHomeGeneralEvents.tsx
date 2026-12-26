"use client";

import type { EventLanding } from "@/lib/discovery/eventLandings";

import { useMemo, useSyncExternalStore } from "react";
import { AnalyticsCardViewTracker } from "@/components/analytics/AnalyticsCardViewTracker";
import { EventCard, HOME_CARD_IMAGE_SIZES, HOME_CARD_SHELL, activityMockToEventCard } from "@/components/events";
import { HomeEventsSection } from "./HomeEventsSection";
import { getCityLocativePhrase } from "@/lib/city/cityDisplayNames";
import { useFamilyPersona } from "@/contexts/FamilyPersonaContext";
import { applyPersonaRanking } from "../lib/personaRanking";
import { whereToGoTitle } from "../lib/whereTitle";
import type { ActivityMock } from "@/types/activity";

const MAX_PREVIEW_EVENTS = 6;

/** Guests see the public afisha without age chips, registration prompts or additional filter requests. */
const noSubscribe = () => () => {};

export function CityHomeGeneralEvents({
  activities, citySlug, blockedLandings,
}: {
  activities: ActivityMock[]; citySlug: string;
  blockedLandings?: readonly EventLanding[];
  periodLabel?: "На ближайшие 30 дней" | "Ближайшие события";
}) {
  const context = useFamilyPersona();
  // Блок гидрируется позже шапки (Suspense): на первом рендере повторяем сервер, семью применяем после.
  const hydrated = useSyncExternalStore(noSubscribe, () => true, () => false);
  const family = hydrated ? context : null;
  const preview = useMemo(() => {
    const personas = family?.personas ?? [];
    const selected = family?.selectedPersonaIds ?? [];
    // Ничего не выбрано — это «Все»: учитываем всю семью (и аккаунта, и гостя).
    return applyPersonaRanking(activities, { personas, selectedPersonaIds: selected.length ? selected : personas.map((p) => p.id) });
  }, [activities, family?.personas, family?.selectedPersonaIds]);
  const title = whereToGoTitle(family?.personas ?? [], family?.selectedPersonaIds ?? [], getCityLocativePhrase(citySlug));

  return <HomeEventsSection title={title} citySlug={citySlug} blockedLandings={blockedLandings}
    status={preview.length ? null : <p role="status" className="py-6 text-sm text-muted-foreground">Событий пока нет.</p>}>
    {preview.slice(0, MAX_PREVIEW_EVENTS).map((activity, index) => (
      <div key={activity.id} className={HOME_CARD_SHELL}>
        <AnalyticsCardViewTracker entityType="EVENT" entityId={activity.id} vertical="CITY" citySlug={citySlug}
          threshold={0.5} dwellMs={1000} meta={{ section: "afisha", exposureId: activity.exposureId ?? null }}>
          <EventCard {...activityMockToEventCard(activity, citySlug)} cta={null} coverRatio="1/1"
            imageSizes={HOME_CARD_IMAGE_SIZES} imagePriority={index < 2} />
        </AnalyticsCardViewTracker>
      </div>
    ))}
  </HomeEventsSection>;
}
