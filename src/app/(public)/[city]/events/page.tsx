import { permanentRedirect } from "next/navigation";
import { resolveEventLandingAddress } from "@/server/discovery/eventLandingAddresses";
import { legacyEventLandingRedirect, parseEventLandingPath } from "@/lib/discovery/eventLandings";
import { findCityBySlug } from "@/server/geo/findCityBySlug";
import type { Metadata } from "next";
import { CityShell } from "@/components/city/CityShell";
import { BelarusTripIdeas } from "@/components/discovery/BelarusTripIdeas";
import {
  buildCityEventsListingMetadata,
  cityEventsListingPath,
  withListingPage,
} from "@/lib/seo/cityKudaListingMetadata";
import { parseListingPage, toUrlSearchParams } from "@/server/discovery/kudaListingPage";
import { applyGlobalRobotsOverride } from "@/lib/seo/globalNoindex";

interface PageProps {
  params: Promise<{ city: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ city: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<Metadata> {
  const { city: citySlug } = await params;
  const query = await searchParams;
  const discoveryKeys = new Set(["preset", "from", "to", "dateFrom", "dateTo", "when", "age", "category", "genre", "occasion", "format", "metro", "district", "nearby", "free", "priceMin", "priceMax", "adultOnly", "explore"]);
  const isFiltered = Object.keys(query).some((key) => discoveryKeys.has(key));
  if (citySlug === "belarus") {
    return applyGlobalRobotsOverride({ title: "Куда поехать с детьми по Беларуси — mamaGo", robots: { index: false, follow: true } });
  }
  if (legacyEventLandingRedirect(citySlug, toUrlSearchParams(query))) {
    return applyGlobalRobotsOverride({ robots: { index: false, follow: true } });
  }
  const metadata = withListingPage(
    await buildCityEventsListingMetadata(citySlug),
    cityEventsListingPath(citySlug),
    parseListingPage(query.page),
  );
  if (isFiltered) metadata.robots = { index: false, follow: true };
  return applyGlobalRobotsOverride(metadata);
}

/**
 * Каноническая страница интента «Куда пойти» (афиша / discovery).
 * `/[city]/kuda` и корень `/[city]` указывают сюда через canonical или redirect.
 */
export default async function CityEventsListingPage({
  params,
  searchParams,
}: PageProps) {
  const { city: citySlug } = await params;
  const resolvedSearchParams = await searchParams;
  if (citySlug === "belarus") return <BelarusTripIdeas searchParams={resolvedSearchParams} />;

  const destination = legacyEventLandingRedirect(citySlug, toUrlSearchParams(resolvedSearchParams));
  const candidate = destination && parseEventLandingPath(destination.split("?")[0]);
  if (destination && candidate &&
      await resolveEventLandingAddress(citySlug, candidate.landing) &&
      await findCityBySlug(citySlug, { isActive: true, select: { id: true } })) {
    permanentRedirect(destination);
  }

  return (
    <CityShell
      citySlug={citySlug}
      intent="kuda"
      searchParams={resolvedSearchParams}
    />
  );
}
