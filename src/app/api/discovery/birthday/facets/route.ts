import { NextRequest, NextResponse } from "next/server";
import { PartyCategory } from "@prisma/client";
import { parseAppliedFromUrl } from "@/features/filters/discovery/discoveryFilterParams";
import { findCityBySlug } from "@/server/geo/findCityBySlug";
import { getBirthdayFacets } from "@/server/discovery/birthdayDiscoveryFeed";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const city = await findCityBySlug(params.get("city") ?? "minsk");
  if (!city) return NextResponse.json({ error: "CITY_NOT_FOUND" }, { status: 404 });
  const { categories: [category], age, free, priceMin, priceMax } = parseAppliedFromUrl(params);
  return NextResponse.json(await getBirthdayFacets(city.id, city.slug, {
    category: category === "PACKAGE" || Object.values(PartyCategory).includes(category as PartyCategory) ? category as PartyCategory | "PACKAGE" : null,
    age,
    free,
    priceMin,
    priceMax,
  }));
}
