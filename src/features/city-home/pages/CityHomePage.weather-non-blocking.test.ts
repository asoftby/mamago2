import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

// --- Regression guard: the external weather call (getHeroContext) must live
// inside a Suspense boundary, not in the awaited chain that produces the
// main sections (kuda/routes/articles/classes). This pins the P0 fix that
// stops a slow/unavailable Open-Meteo from delaying the whole page. ---

const source = fs.readFileSync(path.join(__dirname, "CityHomePage.tsx"), "utf8");

// getHeroContext must only be called inside the dedicated async section
// component, not awaited directly in the page body before the main
// Promise.all.
const heroSectionMatch = source.match(
  /async function HeroWeatherSection[\s\S]*?getHeroContext\(/,
);
assert.ok(heroSectionMatch, "getHeroContext must be called from HeroWeatherSection");

const beforeHeroSection = source.slice(0, source.indexOf("async function HeroWeatherSection"));
assert.ok(
  !beforeHeroSection.includes("getHeroContext("),
  "getHeroContext must not be awaited before HeroWeatherSection / the main Promise.all",
);

assert.ok(
  /<Suspense fallback=\{<WeatherStoryRingSkeleton \/>\}>\s*<HeroWeatherSection/.test(source),
  "HeroWeatherSection must be wrapped in a Suspense boundary with a deterministic fallback",
);

// The events feed is derived from the user promise, independently of the
// weather Suspense boundary; rendering does not await external weather.
assert.ok(
  /eventsPromise = userPromise\.then/.test(source),
  "Home events must load independently of external weather",
);

// Section headings stream in later, so the page itself must own exactly one H1.
assert.equal(source.match(/<h1[ >]/g)?.length, 1, "Home page must render one H1 outside the streamed sections");
assert.ok(source.indexOf("<h1") < source.indexOf("<StoriesSection cityId="), "H1 must precede the home sections");

console.log("CityHomePage weather-non-blocking test: OK");
