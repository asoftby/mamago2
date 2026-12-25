import { NextResponse } from "next/server";
import { listPublicCitySelectorOptions } from "@/server/city/publicCitySelector";

const CACHE_HEADERS = { "Cache-Control": "no-store" };

export async function GET() {
  try {
    const cities = await listPublicCitySelectorOptions();
    return NextResponse.json({ cities }, { headers: CACHE_HEADERS });
  } catch (error) {
    console.error("[public/cities GET]", error);
    return NextResponse.json(
      { cities: [] },
      { status: 503, headers: CACHE_HEADERS },
    );
  }
}
