import { isEventLandingSlug } from "@/lib/discovery/eventLandings";
import { loadEventLanding } from "@/server/discovery/eventLandingListing";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/server";
import { findCityBySlug } from "@/server/geo/findCityBySlug";
import { getActivePublicOccasions } from "@/lib/discovery/occasions";
import { loadKudaListingPage, parseListingPage } from "@/server/discovery/kudaListingPage";

/**
 * Next afisha page for client-side infinite scroll. Same ranking, filters and
 * «Для кого» partition as the SSR `?page=N` render of `/{city}/events`.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const landing = params.get("landing");
  if (landing && isEventLandingSlug(landing)) {
    const data = await loadEventLanding(params.get("listingCity") ?? "minsk", landing, params.toString());
    if (!data) return NextResponse.json({ error: "CITY_NOT_FOUND" }, { status: 404 });
    return listingResponse(data.listing);
  }
  // `listingCity` (not `city`): listing URLs may carry their own `city` query param.
  const city = await findCityBySlug(params.get("listingCity") ?? "minsk");
  if (!city) return NextResponse.json({ error: "CITY_NOT_FOUND" }, { status: 404 });

  const [user, activeOccasions] = await Promise.all([getCurrentUser(), getActivePublicOccasions()]);
  const listing = await loadKudaListingPage({
    cityId: city.id,
    citySlug: city.slug,
    userId: user?.id ?? null,
    searchParams: params,
    page: parseListingPage(params.get("page")),
    // Афиша внутри статьи показывает по пять рядов.
    pageSize: params.get("size") === "10" ? 10 : undefined,
    activeOccasionSlugs: new Set(activeOccasions.map(occasion => occasion.slug)),
    // Same scope as the SSR render and the count/facets APIs (#795).
    explicitTerritorySlug: params.get("explore") === "1" ? city.slug : null,
  });

  return listingResponse(listing);
}

function listingResponse(listing: Awaited<ReturnType<typeof loadKudaListingPage>>) {
  return NextResponse.json(
    {
      page: listing.page,
      totalPages: listing.totalPages,
      total: listing.total,
      offset: listing.offset,
      items: listing.items,
      secondaryHeading: listing.secondaryHeading,
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
