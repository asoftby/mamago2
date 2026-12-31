"use client";

import { BLOCK_HEADING } from "@/components/publication-page/blockTitle";
import {
  EventCard,
  activityMockToEventCard,
  EVENT_CARD_SHELL,
} from "@/components/events";
import { HorizontalCardRow } from "@/features/city-home/components/HorizontalCardRow";
import type { ActivityMock } from "@/types/activity";

interface PlaceEventsSectionProps {
  activities: ActivityMock[];
  citySlug: string;
}

export function PlaceEventsSection({ activities, citySlug }: PlaceEventsSectionProps) {
  if (activities.length === 0) return null;

  return (
    <section className="bg-white py-5">
      <div className="mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-7" id="events">
        <h2 className={`mb-4 ${BLOCK_HEADING}`}>События в этом месте</h2>

        <HorizontalCardRow>
          {activities.slice(0, 4).map((activity) => (
            <div key={activity.id} className={EVENT_CARD_SHELL}>
              <EventCard {...activityMockToEventCard(activity, citySlug)} />
            </div>
          ))}
        </HorizontalCardRow>
      </div>


    </section>
  );
}
