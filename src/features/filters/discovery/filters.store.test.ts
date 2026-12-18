import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  defaultFilters,
  getDiscoveryFilterActiveCount,
  getModalFilterCount,
  hasAnyNonTrackingUrlParams,
  optimisticFiltersSettled,
  normalizeStoredDiscoveryFilters,
  shouldClearStoredDiscoveryState,
  parseAppliedFromUrl,
  serializeAppliedToSearchParams,
} from "./filters.store";

test("explicitly clearing the final filter invalidates stored discovery state", () => {
  assert.equal(shouldClearStoredDiscoveryState(defaultFilters), true);
  assert.equal(
    shouldClearStoredDiscoveryState({ ...defaultFilters, free: true }),
    false,
  );
});

test("event filters survive URL serialization and parsing", () => {
  const filters = {
    ...defaultFilters,
    whenPreset: "WEEKEND" as const,
    age: ["3-5"],
    categories: ["theatre", "workshops"],
    genres: ["puppet", "musical"],
    format: "OFFLINE" as const,
    district: "central",
    metro: "metro-1",
    free: true,
  };
  const params = serializeAppliedToSearchParams(new URLSearchParams(), filters);
  assert.deepEqual(parseAppliedFromUrl(params as never), filters);
  assert.equal(getDiscoveryFilterActiveCount(filters), 8);
  assert.equal(params.get("category"), "theatre,workshops");
  assert.equal(params.get("genre"), "puppet,musical");
  assert.equal(params.get("preset"), "weekend");
});

test("persona identifiers never survive public discovery URL serialization or parsing", () => {
  const filters = { ...defaultFilters, profile: "child-1", age: ["3-5"], occasionSlug: "halloween" };
  const legacy = new URLSearchParams("profile=legacy-child-id&utm_source=instagram");
  const params = serializeAppliedToSearchParams(legacy, filters);
  assert.equal(params.has("profile"), false);
  assert.equal(params.get("age"), "3-5");
  assert.equal(params.get("occasion"), "halloween");
  assert.equal(params.get("utm_source"), "instagram");
  assert.deepEqual(parseAppliedFromUrl(params as never), { ...filters, profile: null });
  assert.equal(parseAppliedFromUrl(legacy as never).profile, null);
  assert.equal(normalizeStoredDiscoveryFilters({ profile: "stored-child-id" }).profile, null);
});

test("reset serialization from an empty base clears primary, secondary, and budget", () => {
  const stale = new URLSearchParams("preset=TODAY&free=true&sec=free_only%3Atrue&budget=30");
  const params = serializeAppliedToSearchParams(new URLSearchParams(), defaultFilters);
  assert.equal(params.toString(), "");
  assert.notEqual(stale.toString(), params.toString());
  assert.equal(getDiscoveryFilterActiveCount(defaultFilters), 0);
});

test("adultOnly round-trips and contributes to unified active count", () => {
  const filters = { ...defaultFilters, adultOnly: true };
  const params = serializeAppliedToSearchParams(new URLSearchParams(), filters);
  assert.deepEqual(parseAppliedFromUrl(params as never), filters);
  assert.equal(params.get("adultOnly"), "true");
  assert.equal(getDiscoveryFilterActiveCount(filters), 1);
});

test("price range round-trips, preserves tracking params, and resets canonically", () => {
  const base = new URLSearchParams("utm_source=instagram&gclid=click&priceMin=10&priceMax=90");
  const constrained = { ...defaultFilters, priceMin: 20, priceMax: 50 };
  const params = serializeAppliedToSearchParams(base, constrained);
  assert.equal(params.get("priceMin"), "20");
  assert.equal(params.get("priceMax"), "50");
  assert.equal(params.get("utm_source"), "instagram");
  assert.equal(params.get("gclid"), "click");
  assert.deepEqual(parseAppliedFromUrl(params as never), constrained);

  const reset = serializeAppliedToSearchParams(params, defaultFilters);
  assert.equal(reset.get("priceMin"), null);
  assert.equal(reset.get("priceMax"), null);
  assert.equal(reset.get("utm_source"), "instagram");
});

test("free normalizes numeric range off and price remains one badge group", () => {
  const params = serializeAppliedToSearchParams(
    new URLSearchParams(),
    { ...defaultFilters, free: true, priceMin: 20, priceMax: 50 },
  );
  assert.equal(params.get("free"), "true");
  assert.equal(params.get("priceMin"), null);
  assert.equal(params.get("priceMax"), null);
  const parsed = parseAppliedFromUrl(new URLSearchParams("free=true&priceMin=20&priceMax=50") as never);
  assert.equal(parsed.priceMin, null);
  assert.equal(parsed.priceMax, null);
  assert.equal(getModalFilterCount({ ...defaultFilters, priceMin: 20, priceMax: 50 }), 1);
  assert.equal(getModalFilterCount({ ...defaultFilters, free: true, priceMin: 20, priceMax: 50 }), 1);
});

// --- C3: localStorage hydration gate must ignore tracking params ---

test("hydration gate blocks on a real discovery param", () => {
  const params = new URLSearchParams("from=2026-08-29");
  assert.equal(hasAnyNonTrackingUrlParams(params as never), true);
});

test("hydration gate blocks on an unrelated non-tracking param (e.g. a stray share id)", () => {
  const params = new URLSearchParams("ref=abc123");
  assert.equal(hasAnyNonTrackingUrlParams(params as never), true);
});

test("hydration gate does NOT block on utm_* alone — Instagram is the main traffic channel", () => {
  const params = new URLSearchParams(
    "utm_source=instagram&utm_medium=social&utm_campaign=aug&utm_term=x&utm_content=y",
  );
  assert.equal(hasAnyNonTrackingUrlParams(params as never), false);
});

test("hydration gate does NOT block on gclid/fbclid/yclid alone", () => {
  const params = new URLSearchParams("fbclid=abc&gclid=def&yclid=ghi");
  assert.equal(hasAnyNonTrackingUrlParams(params as never), false);
});

test("hydration gate still blocks when a real filter param rides along with utm_*", () => {
  const params = new URLSearchParams("utm_source=instagram&free=true");
  assert.equal(hasAnyNonTrackingUrlParams(params as never), true);
});

test("hydration gate does NOT block on Instagram share ids (igshid/igsh) or ymclid/msclkid/_openstat", () => {
  const params = new URLSearchParams("igshid=abc&igsh=def&ymclid=ghi&msclkid=jkl&_openstat=mno");
  assert.equal(hasAnyNonTrackingUrlParams(params as never), false);
});

// --- Kuda modal badge now includes date and who: all URL filters are visible ---

test("getModalFilterCount counts whenPreset as one dimension", () => {
  const filters = { ...defaultFilters, whenPreset: "TODAY" as const };
  assert.equal(getModalFilterCount(filters), 1);
});

test("getModalFilterCount counts dateFrom/dateTo as one dimension", () => {
  const filters = { ...defaultFilters, dateFrom: "2026-08-29", dateTo: "2026-08-31" };
  assert.equal(getModalFilterCount(filters), 1);
});

test("getModalFilterCount counts age, format, metro-or-district as one group, and free", () => {
  const filters = {
    ...defaultFilters,
    age: ["3-5"],
    format: "OFFLINE" as const,
    metro: "metro-1",
    district: "central",
    free: true,
  };
  // age=1, format=1, (metro+district)=1 group, free=1 => 4
  assert.equal(getModalFilterCount(filters), 4);
});

test("getModalFilterCount folds adultOnly into the age group (A2: chip lives in the age block)", () => {
  const withAdultOnly = { ...defaultFilters, adultOnly: true };
  assert.equal(getModalFilterCount(withAdultOnly), 1);
  const withBoth = { ...defaultFilters, age: ["18+"], adultOnly: true };
  assert.equal(getModalFilterCount(withBoth), 1);
});

test("getModalFilterCount counts 1 when only 18+ is selected and nothing else", () => {
  // Exact scenario flagged in review: adultOnly alone must not fall through the condition.
  assert.equal(getModalFilterCount({ ...defaultFilters, adultOnly: true }), 1);
});

test("category and genre each count as one modal filter dimension", () => {
  assert.equal(getModalFilterCount({ ...defaultFilters, categories: ["theatre", "workshops"], genres: ["puppet"] }), 2);
});

test("category and genre deep links parse as deduplicated multi-select values", () => {
  const parsed = parseAppliedFromUrl(new URLSearchParams("category=theatre,workshops,theatre&genre=puppet,musical,puppet") as never);
  assert.deepEqual(parsed.categories, ["theatre", "workshops"]);
  assert.deepEqual(parsed.genres, ["puppet", "musical"]);
});

test("session restore preserves category and genre multi-select state", () => {
  const restored = normalizeStoredDiscoveryFilters({ categories: ["theatre", "workshops"], genres: ["puppet"] });
  assert.deepEqual(restored.categories, ["theatre", "workshops"]);
  assert.deepEqual(restored.genres, ["puppet"]);
  assert.deepEqual(normalizeStoredDiscoveryFilters({ free: true }).categories, []);
});

// --- Overlay must not get stuck on CSV order (age has no canonical click order) ---

test("optimisticFiltersSettled ignores age array order — clicking 5-7 then 3-5 still settles against a 3-5,5-7 URL", () => {
  const optimisticFromClickOrder = { ...defaultFilters, age: ["5-7", "3-5"] };
  const appliedFromUrl = { ...defaultFilters, age: ["3-5", "5-7"] };
  assert.equal(optimisticFiltersSettled(optimisticFromClickOrder, appliedFromUrl), true);
});

test("optimisticFiltersSettled is false while a real difference remains (not just reordered)", () => {
  const optimistic = { ...defaultFilters, age: ["3-5"] };
  const appliedFromUrl = { ...defaultFilters, age: ["3-5", "5-7"] };
  assert.equal(optimisticFiltersSettled(optimistic, appliedFromUrl), false);
});

test("optimisticFiltersSettled: identical filters settle", () => {
  const filters = { ...defaultFilters, free: true, metro: "metro-1" };
  assert.equal(optimisticFiltersSettled(filters, { ...filters }), true);
});

test("lowercase public presets round-trip, legacy uppercase links still parse", () => {
  for (const [urlValue, internalValue] of [["today", "TODAY"], ["tomorrow", "TOMORROW"], ["weekend", "WEEKEND"]] as const) {
    const parsed = parseAppliedFromUrl(new URLSearchParams(`preset=${urlValue}`));
    assert.equal(parsed.whenPreset, internalValue);
    assert.equal(parseAppliedFromUrl(new URLSearchParams(`preset=${internalValue}`)).whenPreset, internalValue);
    assert.equal(serializeAppliedToSearchParams(new URLSearchParams(), parsed).get("preset"), urlValue);
  }
  assert.equal(parseAppliedFromUrl(new URLSearchParams("preset=unknown")).whenPreset, null);
});

test("category hub paths skip session hydration / restore (clean URL after New Year)", () => {
  const store = readFileSync(new URL("./filters.store.ts", import.meta.url), "utf8");
  assert.match(store, /isEventCategoryHubPath/);
  assert.match(store, /if \(isEventCategoryHubPath\(pathname\)\) \{\s*return appliedFromUrl;/);
  assert.match(store, /if \(isEventCategoryHubPath\(pathname\)\) return;/);
});
