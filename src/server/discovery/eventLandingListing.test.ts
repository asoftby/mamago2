import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { applyEventLandingParams, type EventLanding } from "@/lib/discovery/eventLandings";
import { eventLandingHeading, eventLandingMetadata } from "@/lib/seo/eventLandingMetadata";
import { resolveLandingEventFilters } from "./eventLandingListing";
import { listEventLandingSitemapEntries } from "./eventLandingSitemap";

const activeOccasions = new Set(["new-year"]);

function resolve(landing: EventLanding, now: string, season: { startsAt: Date; endsAt: Date } | null = null, query = "") {
  return resolveLandingEventFilters(
    landing, applyEventLandingParams(new URLSearchParams(query), landing),
    "Europe/Minsk", new Date(now), season, activeOccasions,
  );
}

test("today and tomorrow roll over at city midnight, including the new calendar year", () => {
  const before = "2026-12-31T20:59:59Z";
  const after = "2026-12-31T21:00:00Z";
  assert.equal(resolve("today", before)?.dateRange?.start.toISOString(), "2026-12-30T21:00:00.000Z");
  assert.equal(resolve("today", after)?.dateRange?.start.toISOString(), "2026-12-31T21:00:00.000Z");
  assert.equal(resolve("tomorrow", after)?.dateRange?.start.toISOString(), "2027-01-01T21:00:00.000Z");
  assert.equal(resolve("tomorrow", after, null, "from=2025-01-01")?.dateRange?.start.toISOString(), "2027-01-01T21:00:00.000Z");
});

test("weekend covers Saturday and Sunday, then only Sunday after Saturday ends", () => {
  const expectedEnd = "2026-12-13T21:00:00.000Z";
  for (const now of ["2026-12-11T12:00Z", "2026-12-12T12:00Z"]) {
    const range = resolve("weekend", now)?.dateRange;
    assert.equal(range?.start.toISOString(), "2026-12-11T21:00:00.000Z");
    assert.equal(range?.end.toISOString(), expectedEnd);
  }
  const sunday = resolve("weekend", "2026-12-12T21:00Z")?.dateRange;
  assert.equal(sunday?.start.toISOString(), "2026-12-12T21:00:00.000Z");
  assert.equal(sunday?.end.toISOString(), expectedEnd);
});

test("New Year uses the configured inclusive season, with no evergreen fall-through", () => {
  for (const year of [2026, 2027]) {
    const season = {
      startsAt: new Date(`${year}-12-01T00:00Z`),
      endsAt: new Date(`${year + 1}-01-10T20:59:59.999Z`),
    };
    assert.equal(resolve("new-year", `${year}-11-30T23:59Z`, season), null);
    const filters = resolve("new-year", `${year}-12-25T10:00Z`, season, "occasion=other");
    assert.equal(filters?.occasionSlug, "new-year");
    assert.equal(filters?.dateRange?.end.toISOString(), `${year + 1}-01-10T21:00:00.000Z`);
    assert.equal(resolve("new-year", `${year + 1}-01-10T21:00Z`, season), null);
    assert.equal(resolve("new-year", `${year}-12-25T10:00Z`, season, "from=2024-01-01"), null);
  }
});

test("landing SEO has unique city copy, clean canonical paths and appropriate robots", () => {
  const previous = { ...process.env };
  try {
    process.env.APP_ENV = "production";
    process.env.SITE_INDEXING_ENABLED = "true";
    delete process.env.SITE_NOINDEX_FORCE;
    const landings = ["new-year", "today", "tomorrow", "weekend"] as const;
    const metadata = landings.map((landing) => eventLandingMetadata("minsk", landing, new URLSearchParams("utm_source=test"), true));
    assert.equal(new Set(metadata.map((item) => item.title)).size, 4);
    assert.equal(new Set(metadata.map((item) => item.description)).size, 4);
    for (const item of metadata) assert.equal(item.robots, undefined);
    assert.notEqual(eventLandingHeading("minsk", "today"), eventLandingHeading("brest", "today"));
    assert.match(String(metadata[0]?.alternates?.canonical), /\/minsk\/events\/new-year$/);
    for (const [query, hasEvents] of [["age=3-5", true], ["page=2", true], ["explore=1", true], ["", false]] as const) {
      const result = eventLandingMetadata("minsk", "today", new URLSearchParams(query), hasEvents);
      assert.deepEqual(result.robots, { index: false, follow: true });
      assert.match(String(result.alternates?.canonical), /\/minsk\/events\/today$/);
    }
    process.env.APP_ENV = "dev";
    assert.deepEqual(eventLandingMetadata("minsk", "today", new URLSearchParams(), true).robots, { index: false, follow: false });
  } finally {
    process.env = previous;
  }
});

test("sitemap uses bounded public availability queries across all cities and skips empty or inactive landings", async () => {
  const occasion = mock.fn(async () => null);
  type Match = { cityId: string; place: { cityId: string } | null; venue: { cityId: string } | null };
  const events = mock.fn<(query: { take: number; where: unknown }) => Promise<Match[]>>(async () => []);
  events.mock.mockImplementationOnce(async () => [
    { cityId: "other", place: { cityId: "brest" }, venue: { cityId: "minsk" } },
    { cityId: "brest", place: null, venue: null },
  ]);
  const claims = mock.fn(async () => [{ city: "brest", landing: "today" }]);
  const db = { $queryRaw: claims, occasion: { findFirst: occasion }, activity: { findMany: events } };
  const result = await listEventLandingSitemapEntries([
    { id: "minsk", slug: "minsk" }, { id: "brest", slug: "brest" },
  ], "https://example.test", new Date("2026-12-11T10:00Z"), db as unknown as Parameters<typeof listEventLandingSitemapEntries>[3]);
  assert.deepEqual(result.map((entry) => entry.url), ["https://example.test/minsk/events/today"]);
  assert.equal(claims.mock.callCount(), 1);
  assert.equal(occasion.mock.callCount(), 1);
  assert.equal(events.mock.callCount(), 3);
  for (const call of events.mock.calls) {
    assert.equal(call.arguments[0]?.take, 240);
    assert.match(JSON.stringify(call.arguments[0]?.where), /withdrawnAt/);
    assert.match(JSON.stringify(call.arguments[0]?.where), /"agePolicy":\{"not":"ADULT_ONLY"\}/);
  }
});
