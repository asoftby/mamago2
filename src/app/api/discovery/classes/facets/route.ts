import { NextRequest, NextResponse } from "next/server";
import { parseAppliedFromUrl } from "@/features/filters/discovery/discoveryFilterParams";
import { findCityBySlug } from "@/server/geo/findCityBySlug";
import { getClassesFacets } from "@/server/discovery/classesListingPage";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const city = await findCityBySlug(params.get("city") ?? "minsk");
  if (!city) return NextResponse.json({ error: "CITY_NOT_FOUND" }, { status: 404 });
  const { free, priceMin, priceMax, format, topics } = parseAppliedFromUrl(params);
  return NextResponse.json(await getClassesFacets(city.id, city.slug, {
    chipSlug: params.get("chip"),
    free,
    priceMin,
    priceMax,
    format,
    topics,
    age: params.get("age")?.split(",").filter(Boolean) ?? [],
  }));
}
