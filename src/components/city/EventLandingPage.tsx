import { notFound } from "next/navigation";
import { CityShell } from "./CityShell";
import { eventLandingHeading, eventLandingMetadata } from "@/lib/seo/eventLandingMetadata";
import type { EventLanding } from "@/lib/discovery/eventLandings";
import { loadEventLanding } from "@/server/discovery/eventLandingListing";
import { toUrlSearchParams, type ListingSearchParams } from "@/server/discovery/kudaListingPage";

export async function generateEventLandingMetadata(city: string, landing: EventLanding, searchParams: ListingSearchParams) {
  const query = toUrlSearchParams(searchParams);
  const data = await loadEventLanding(city, landing, query.toString());
  if (!data) notFound();
  return eventLandingMetadata(city, landing, query, data.listing.items.length > 0);
}

export function EventLandingPage({ city, landing, searchParams }: {
  city: string;
  landing: EventLanding;
  searchParams: ListingSearchParams;
}) {
  return <CityShell
    citySlug={city}
    intent="kuda"
    searchParams={searchParams}
    eventLanding={landing}
    pageTitleOverride={eventLandingHeading(city, landing)}
  />;
}
