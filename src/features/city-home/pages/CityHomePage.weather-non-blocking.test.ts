import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

// --- Regression guard: a slow or unavailable Open-Meteo must never delay the
// home page. ---

const source = fs.readFileSync(path.join(__dirname, "CityHomePage.tsx"), "utf8");

// Weather moved to the header, which asks for it from the browser: the page must not call it at all.
assert.ok(!/getHeroContext|HeroWeather/.test(source), "Home page must not wait for the external weather call");

// The events feed is derived from the user promise, independently of the
// weather Suspense boundary; rendering does not await external weather.
assert.ok(
  /eventsPromise = userPromise\.then/.test(source),
  "Home events must start loading without waiting for other sections",
);

// Section headings stream in later, so the page itself must own exactly one H1.
assert.equal(source.match(/<h1[ >]/g)?.length, 1, "Home page must render one H1 outside the streamed sections");
assert.ok(source.indexOf("<h1") < source.indexOf("<HomeWhoRow "), "H1 must precede the home sections");

console.log("CityHomePage weather-non-blocking test: OK");
