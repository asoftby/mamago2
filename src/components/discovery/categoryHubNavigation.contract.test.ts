import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  defaultFilters,
  discoveryFiltersSignature,
  parseAppliedFromUrl,
  withImplicitListingFilters,
} from "@/features/filters/discovery/discoveryFilterParams";
import {
  getDiscoveryIntentForPublicationPath,
  isEventCategoryHubPath,
  isPublicationDetailPath,
} from "@/lib/intent";

const hubPage = readFileSync(
  new URL("../../app/(public)/[city]/events/category/[category]/page.tsx", import.meta.url),
  "utf8",
);
const grid = readFileSync(new URL("./DiscoveryActivitiesGrid.tsx", import.meta.url), "utf8");
const store = readFileSync(
  new URL("../../features/filters/discovery/filters.store.ts", import.meta.url),
  "utf8",
);

test("category hub page injects route category as implicitFilters only", () => {
  assert.match(hubPage, /implicitFilters=\{\{ category: hub\.category\.slug \}\}/);
  assert.match(hubPage, /intent="kuda"/);
});

test("clean category path is not a publication detail and does not hydrate publication session filters", () => {
  const path = "/minsk/events/category/theatre";
  assert.equal(isEventCategoryHubPath(path), true);
  assert.equal(isPublicationDetailPath(path), false);
  assert.equal(getDiscoveryIntentForPublicationPath(path), null);
  assert.match(store, /isEventCategoryHubPath\(pathname\)/);
});

test("direct clean hub entry: client effective filters match server (no skeleton)", () => {
  const hub = { category: "theatre" };
  const server = discoveryFiltersSignature(
    parseAppliedFromUrl(new URLSearchParams({ category: hub.category })),
  );
  const client = discoveryFiltersSignature(
    withImplicitListingFilters(defaultFilters, hub),
  );
  assert.equal(client, server);
  assert.equal(withImplicitListingFilters(defaultFilters, hub).occasionSlug ?? null, null);
});

test("leaving New Year for a clean hub must drop inherited occasion from the pending signature", () => {
  const hub = { category: "theatre" };
  const inherited = parseAppliedFromUrl(new URLSearchParams("occasion=new-year"));
  // Bug reproduction: comparing server clean-hub signature against client that still
  // carries occasion (session hydration) never settles → eternal skeleton.
  const serverClean = discoveryFiltersSignature(
    parseAppliedFromUrl(new URLSearchParams({ category: hub.category })),
  );
  const buggyClient = discoveryFiltersSignature(
    withImplicitListingFilters(inherited, hub),
  );
  assert.notEqual(buggyClient, serverClean, "precondition: inherited occasion mismatches clean hub");

  // Fixed client on a clean hub URL: appliedFromUrl is empty (no session hydrate).
  const fixedClient = discoveryFiltersSignature(
    withImplicitListingFilters(defaultFilters, hub),
  );
  assert.equal(fixedClient, serverClean);
});

test("explicit URL filters on a category hub are preserved; route category still wins", () => {
  const hub = { category: "theatre" };
  const explicit = parseAppliedFromUrl(
    new URLSearchParams("age=3-5&occasion=new-year&category=circus"),
  );
  const effective = withImplicitListingFilters(explicit, hub);
  assert.deepEqual(effective.categories, ["theatre"]);
  assert.deepEqual(effective.age, ["3-5"]);
  assert.equal(effective.occasionSlug, "new-year");
});

test("listing grid shows skeleton only while pending, then empty state or results", () => {
  assert.match(grid, /const isPending = kudaListing/);
  assert.match(grid, /withImplicitListingFilters\(applied, implicitFilters\)/);
  assert.match(grid, /kudaListing\.filtersSignature/);
  assert.match(grid, /showEmpty/);
  assert.match(grid, /Пока нет событий по вашему запросу/);
  assert.match(grid, /Сбросить фильтры/);
  assert.match(grid, /animate-pulse/);
});
