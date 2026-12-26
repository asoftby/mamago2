"use client";

import { EventVenueBlock } from "@/components/event-page/EventPageBlocks";
import type { OfferPageData } from "@/lib/offer/offerPageTypes";

/** The «Где» block of the event page, filled with the offer's place. */
export function OfferPlace({ place, citySlug }: { place: NonNullable<OfferPageData["place"]>; citySlug: string }) {
  return (
    <EventVenueBlock venue={{ ...place, placeHref: place.slug ? `/${citySlug}/places/${place.slug}` : undefined }} />
  );
}
