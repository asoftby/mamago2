import assert from "node:assert/strict";
import { buildNextPageParams, KUDA_LISTING_PAGE_SIZE, listingPageHref, paginateKudaFeed } from "./kudaListingPagination";
import {
  defaultFilters,
  discoveryFiltersSignature,
  parseAppliedFromUrl,
  parseDateParams,
  resetListingPage,
  withImplicitListingFilters,
} from "@/features/filters/discovery/discoveryFilterParams";
import { serializeAppliedToSearchParams, stripAgeFromStoredDiscoverySession } from "@/features/filters/discovery/filters.store";
import { resolveEventDateRange } from "@/server/discovery/eventFilterSemantics";
import { buildBudgetSearchParams } from "@/features/filters/discovery/useBudgetFilter";
import { getDiscoveryIntentForPublicationPath, getIntentFromPath, isDiscoveryListingPath, isDiscoverySessionListingPath, isEventCategoryHubPath, isPublicationDetailPath, shouldHideMobileBottomNav, isNonStickyHeaderPath } from "@/lib/intent";
import { getSiteHeaderVariant } from "@/lib/site/siteHeaderVariant";
import { resolveMobileBottomSlot } from "@/lib/mobile/bottomSlot";


assert.equal(KUDA_LISTING_PAGE_SIZE, 24);

const ids = (n: number, prefix: string) => Array.from({ length: n }, (_, i) => ({ id: `${prefix}${i}` }));
const partition = { primary: ids(30, "p"), secondary: ids(5, "s"), secondaryHeading: "Популярное у других семей" };

const p1 = paginateKudaFeed(partition, 1);
assert.equal(p1.total, 35);
assert.equal(p1.totalPages, 2);
assert.equal(p1.items.length, 24);
assert.equal(p1.offset, 1);
assert.ok(p1.items.every((item) => item.feedBucket === "primary"));

const p2 = paginateKudaFeed(partition, 2);
assert.equal(p2.items.length, 11);
assert.equal(p2.offset, 25);
assert.deepEqual(p2.items.map((i) => i.feedBucket), [...Array(6).fill("primary"), ...Array(5).fill("secondary")]);

// Pages concatenate to the exact feed order (no gaps, no duplicates).
const joined = [...p1.items, ...p2.items].map((i) => i.id);
assert.deepEqual(joined, [...partition.primary, ...partition.secondary].map((i) => i.id));

assert.equal(paginateKudaFeed(partition, 3).items.length, 0);
assert.equal(paginateKudaFeed(partition, 0).page, 1);
assert.equal(paginateKudaFeed({ primary: [], secondary: [], secondaryHeading: null }, 1).totalPages, 1);
assert.equal(paginateKudaFeed({ primary: ids(3, "p"), secondary: [], secondaryHeading: "x" }, 1).secondaryHeading, null);

assert.equal(listingPageHref("/minsk/events", "age=3-5&page=4", 1), "/minsk/events?age=3-5");
assert.equal(listingPageHref("/minsk/events", "age=3-5", 2), "/minsk/events?age=3-5&page=2");
assert.equal(listingPageHref("/minsk/events", "", 3), "/minsk/events?page=3");

// ── Category hub: route-implied category (Codex P1) ──────────────────────────
// Server: CityShell merges `category` from the route into the query it renders.
const hub = { category: "theatre" };
const serverSignature = discoveryFiltersSignature(
  parseAppliedFromUrl(new URLSearchParams({ category: hub.category })),
);
// Client on a clean hub URL: browser query has no `category`.
const clientApplied = parseAppliedFromUrl(new URLSearchParams(""));
assert.notEqual(discoveryFiltersSignature(clientApplied), serverSignature, "precondition: raw client filters differ");
assert.equal(
  discoveryFiltersSignature(withImplicitListingFilters(clientApplied, hub)),
  serverSignature,
  "effective client filters must match the server render (no endless skeleton)",
);
// With extra query filters on the hub the route category still wins, like the server.
const withAge = parseAppliedFromUrl(new URLSearchParams("age=3-5&category=circus"));
assert.deepEqual(withImplicitListingFilters(withAge, hub).categories, ["theatre"]);
assert.equal(
  discoveryFiltersSignature(withImplicitListingFilters(withAge, hub)),
  discoveryFiltersSignature(parseAppliedFromUrl(new URLSearchParams({ age: "3-5", category: hub.category }))),
);
assert.equal(withImplicitListingFilters(clientApplied, null), clientApplied);
// Next-page requests keep the hub category.
const next = buildNextPageParams("?age=3-5", { page: 2, citySlug: "minsk", implicitFilters: hub });
assert.equal(next.get("category"), "theatre");
assert.equal(next.get("page"), "2");
assert.equal(next.get("listingCity"), "minsk");
assert.equal(next.get("age"), "3-5");
assert.equal(buildNextPageParams("?category=circus", { page: 3, citySlug: "minsk" }).get("category"), "circus");

// Clean hub after New Year: route category wins; stale occasion must NOT stay in the
// effective client signature (otherwise DiscoveryActivitiesGrid shows eternal skeleton).
{
  const staleFromNewYear = parseAppliedFromUrl(new URLSearchParams("occasion=new-year&age=3-5"));
  assert.equal(staleFromNewYear.occasionSlug, "new-year");
  // Clean hub URL has no query — client applied is empty; only implicit category applies.
  const cleanHubClient = withImplicitListingFilters(defaultFilters, hub);
  assert.equal(cleanHubClient.occasionSlug ?? null, null);
  assert.deepEqual(cleanHubClient.categories, ["theatre"]);
  assert.equal(discoveryFiltersSignature(cleanHubClient), serverSignature);
  // Explicit query filters on the hub are preserved; route category still wins.
  const hubWithExplicit = withImplicitListingFilters(
    parseAppliedFromUrl(new URLSearchParams("age=3-5&occasion=new-year")),
    hub,
  );
  assert.equal(hubWithExplicit.occasionSlug, "new-year");
  assert.deepEqual(hubWithExplicit.age, ["3-5"]);
  assert.deepEqual(hubWithExplicit.categories, ["theatre"]);
}

// A category hub must never inherit hidden filters from another catalog session.
const storedFilters = { ...defaultFilters, age: ["5-7"], whenPreset: "TODAY" as const };
for (const category of ["classes", "theatre", "workshops"]) {
  const path = `/minsk/events/category/${category}`;
  assert.equal(isEventCategoryHubPath(path), true);
  assert.equal(isPublicationDetailPath(path), false);
  assert.equal(getDiscoveryIntentForPublicationPath(path), null);
  assert.equal(getIntentFromPath(path), "kuda");
  assert.equal(isDiscoveryListingPath(path), true);
  assert.equal(isDiscoverySessionListingPath(path), false);
  assert.equal(shouldHideMobileBottomNav(path), false);
  assert.equal(isNonStickyHeaderPath(path), false);
  assert.equal(getSiteHeaderVariant(path), "discovery");
  assert.equal(resolveMobileBottomSlot(path), "plan");
  const server = discoveryFiltersSignature(parseAppliedFromUrl(new URLSearchParams({ category })));
  const canInherit = getDiscoveryIntentForPublicationPath(path) !== null && shouldHideMobileBottomNav(path);
  const client = canInherit ? storedFilters : parseAppliedFromUrl(new URLSearchParams());
  assert.equal(discoveryFiltersSignature(withImplicitListingFilters(client, { category })), server);
}
assert.equal(isDiscoverySessionListingPath("/minsk/events"), true);
assert.equal(isEventCategoryHubPath("/minsk/events/category"), false);
assert.equal(isPublicationDetailPath("/minsk/events/category"), true);
assert.equal(getDiscoveryIntentForPublicationPath("/minsk/events/master-klass"), "kuda");
assert.equal(resolveMobileBottomSlot("/minsk/events/master-klass"), "purchase");
assert.equal(isEventCategoryHubPath("/admin/events/category/classes"), false);

// Removing an age on a hub must also forget it in the catalog session, so that
// returning to the listing does not restore it; unrelated hub writes keep it.
{
  const key = "mmg.discovery.filtersByScope.v1:minsk:kuda";
  const storage = new Map<string, string>();
  Object.assign(globalThis, {
    window: globalThis,
    localStorage: {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => void storage.set(k, v),
      removeItem: (k: string) => void storage.delete(k),
    },
  });
  const hubPath = "/minsk/events/category/theatre";
  const storedAge = () => JSON.parse(storage.get(key)!).age;
  storage.set(key, JSON.stringify({ ...defaultFilters, age: ["5-7"], free: true }));

  stripAgeFromStoredDiscoverySession("minsk", hubPath, { ...defaultFilters, whenPreset: "TODAY" }, []);
  assert.deepEqual(storedAge(), ["5-7"]);

  stripAgeFromStoredDiscoverySession("minsk", hubPath, defaultFilters, ["5-7"]);
  assert.deepEqual(storedAge(), []);
  assert.equal(JSON.parse(storage.get(key)!).free, true);

  Reflect.deleteProperty(globalThis, "window");
  Reflect.deleteProperty(globalThis, "localStorage");
}

// ── Every filter write resets `page` (Codex P2) ──────────────────────────────
const onPage3 = new URLSearchParams("age=3-5&page=3&priceMax=80");
assert.equal(buildBudgetSearchParams(onPage3, 40).get("page"), null, "budget slider drops page");
assert.equal(buildBudgetSearchParams(onPage3, 40).get("priceMax"), "40");
assert.equal(buildBudgetSearchParams(onPage3, null).get("priceMax"), null);
assert.equal(buildBudgetSearchParams(new URLSearchParams("budget=50&page=2"), 30).get("budget"), null);
assert.equal(serializeAppliedToSearchParams(onPage3, { ...defaultFilters, age: ["3-5"] }).get("page"), null);
assert.equal(resetListingPage(new URLSearchParams("page=9&x=1")).toString(), "x=1");
// Territory switch: same serializer as EventTerritoryFilter.navigate() → no stale page.
{
  const territory = serializeAppliedToSearchParams(new URLSearchParams("age=3-5&page=4&explore=1"), { ...defaultFilters, age: ["3-5"] });
  territory.set("explore", "1");
  assert.equal(territory.get("page"), null);
  assert.equal(territory.get("age"), "3-5");
}
// Persona IDs never round-trip through the listing URL (#799).
assert.equal(parseAppliedFromUrl(new URLSearchParams("profile=user1,child2")).profile, null);

// Other URL writers of discovery filters also go through resetListingPage.
import("node:fs").then(({ readFileSync }) => {
  for (const file of [
    "src/features/filters/discovery/useSecondaryFiltersFromUrl.ts",
    "src/features/filters/discovery/DiscoveryFilters.tsx",
    "src/features/filters/discovery/useBudgetFilter.ts",
    "src/features/filters/discovery/filters.store.ts",
  ]) {
    assert.match(readFileSync(file, "utf8"), /resetListingPage\(new URLSearchParams/, `${file} must reset page`);
  }
  // Territory switch (#810) reuses the serializer → page dropped; overview links skip it.
  assert.match(readFileSync("src/components/discovery/EventTerritoryFilter.tsx", "utf8"), /serializeAppliedToSearchParams\(new URLSearchParams\(params\.toString\(\)\), filters\)/);
  assert.match(readFileSync("src/components/discovery/BelarusTripIdeas.tsx", "utf8"), /"metro","page"\]/);
  const hubPage = readFileSync("src/app/(public)/[city]/events/category/[category]/page.tsx", "utf8");
  assert.match(hubPage, /implicitFilters=\{\{ category: hub\.category\.slug \}\}/);
});

console.log("Kuda listing pagination (24/page, stable order, buckets, hrefs, hub category, page reset): OK");

// A broken or legacy date in a public URL must not reach the date labels (HTTP 500).
for (const query of ["from=foo", "dateFrom=x", "to=bar", "from=2026-99-99", "from=2026-02-30", "when=foo"]) {
  const parsed = parseAppliedFromUrl(new URLSearchParams(query));
  assert.deepEqual([parsed.dateFrom, parsed.dateTo, parsed.whenPreset], [null, null, null], query);
}
assert.equal(parseAppliedFromUrl(new URLSearchParams("from=2026-12-13&to=bar")).dateFrom, "2026-12-13");
const legacyToday = parseAppliedFromUrl(new URLSearchParams("when=today"));
assert.deepEqual([legacyToday.dateFrom, legacyToday.whenPreset], [null, "TODAY"]);
assert.deepEqual(
  (({ dateFrom, dateTo }) => [dateFrom, dateTo])(parseAppliedFromUrl(new URLSearchParams("when=2026-12-13,2026-12-14"))),
  ["2026-12-13", "2026-12-14"],
);

// The listing query reads dates through the same parser as the title and chips.
const thursday = new Date("2026-08-13T09:00:00.000Z");
const queriedDays = (query: string) => {
  const { dateFrom, dateTo, whenPreset } = parseDateParams(new URLSearchParams(query));
  const range = resolveEventDateRange({ preset: whenPreset, from: dateFrom, to: dateTo }, thursday, "Europe/Minsk");
  return range && [range.start.toISOString(), range.end.toISOString()];
};
for (const preset of ["today", "tomorrow", "weekend"]) {
  assert.ok(queriedDays(`when=${preset}`), preset);
  assert.deepEqual(queriedDays(`when=${preset}`), queriedDays(`preset=${preset}`));
}
assert.deepEqual(queriedDays("when=2026-12-13,2026-12-14"), queriedDays("from=2026-12-13&to=2026-12-14"));
// Explicit dates win over the old `when`, broken ones do not.
assert.deepEqual(queriedDays("from=foo&dateFrom=2026-12-25&when=today"), queriedDays("from=2026-12-25"));
assert.deepEqual(queriedDays("to=2026-12-20&when=today"), queriedDays("preset=today"));
assert.deepEqual(queriedDays("from=foo&when=today"), queriedDays("preset=today"));
assert.deepEqual(queriedDays("from=2026-12-20&when=today"), queriedDays("from=2026-12-20"));
// A dated `when` stays one day or range even with a stray `to`.
assert.deepEqual(queriedDays("when=2026-12-13&to=2026-12-20"), queriedDays("from=2026-12-13&to=2026-12-13"));
assert.deepEqual(queriedDays("when=2026-12-13,2026-12-14&to=2026-12-20"), queriedDays("from=2026-12-13&to=2026-12-14"));
assert.deepEqual(queriedDays("when=today&to=2026-12-20"), queriedDays("preset=today"));
import("node:fs").then(({ readFileSync }) => {
  for (const path of [
    "src/server/discovery/kudaListingPage.ts",
    "src/components/discovery/BelarusTripIdeas.tsx",
    "src/app/api/discovery/events/facets/route.ts",
    "src/app/api/discovery/events/price-distribution/route.ts",
  ]) {
    const source = readFileSync(path, "utf8");
    assert.match(source, /const dates = parseDateParams\(/, path);
    assert.doesNotMatch(source, /(?:get|first)\("(?:preset|from|to|dateFrom|dateTo|when)"\)/, path);
  }
});
