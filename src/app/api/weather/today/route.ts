import { NextRequest, NextResponse } from "next/server";
import { getHeroContext } from "@/features/hero-weather/lib/get-hero-context";
import { getCityCoordsBySlug, getDefaultBelarusFallbackCoords } from "@/features/hero-weather/lib/belarus-city-coordinates";
import { buildWeatherStoryModel } from "@/features/hero-weather/lib/weather-story-model";
import { findCityBySlug } from "@/server/geo/findCityBySlug";

/**
 * GET /api/weather/today?city=minsk — today's weather for the header circle.
 * Same model as the home «Погода» story; `model` is null when there is no real reading.
 */
export async function GET(req: NextRequest) {
  const slug = req.nextUrl.searchParams.get("city")?.trim().toLowerCase();
  const city = slug
    ? await findCityBySlug(slug, {
        isActive: true,
        select: { id: true, slug: true, name: true, centerLat: true, centerLng: true, lat: true, lng: true },
      })
    : null;
  if (!city) return NextResponse.json({ model: null }, { status: 404 });

  const hero = await getHeroContext({
    cityId: city.id,
    citySlug: city.slug,
    cityName: city.name,
    cityCenterLat: city.centerLat ?? city.lat ?? undefined,
    cityCenterLng: city.centerLng ?? city.lng ?? undefined,
  });
  const timeZone = getCityCoordsBySlug(city.slug)?.timezone ?? getDefaultBelarusFallbackCoords().timezone;
  const model = buildWeatherStoryModel(hero, { timeZone });

  return NextResponse.json(
    { model },
    // A failed reading is not cached, so the next visitor retries.
    { headers: { "Cache-Control": model ? "public, max-age=600, s-maxage=600" : "no-store" } },
  );
}
