import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test, { mock } from "node:test";
import { resolveEventLandingAddress } from "./eventLandingAddresses";
import { EVENT_LANDING_SLUGS, type EventLanding } from "@/lib/discovery/eventLandings";
import { resolveMobileBottomSlot } from "@/lib/mobile/bottomSlot";

test("ordinary event details bypass the landing address query", async () => {
  const claims = mock.fn(async () => []);
  assert.equal(await resolveEventLandingAddress("minsk", "master-klass", claims), null);
  assert.equal(await resolveEventLandingAddress("minsk", "today/", claims), null);
  assert.equal(await resolveEventLandingAddress("belarus", "today", claims), null);
  assert.equal(claims.mock.callCount(), 0);
});

test("a resolved event detail keeps the purchase slot on an otherwise eligible landing path", () => {
  assert.equal(resolveMobileBottomSlot("/minsk/events/today"), "plan");
  assert.equal(resolveMobileBottomSlot("/minsk/events/today", true), "purchase");
});

test("the public route keeps live events, aliases, archives and tombstones ahead of landings", async () => {
  const require = createRequire(import.meta.url);
  // Reuse the repository's Node approach for exercising a Next route without a server.
  const Module = require("node:module") as {
    _load: (this: unknown, request: string, ...args: unknown[]) => unknown;
  };
  const load = Module._load;
  const detailReads: string[] = [];
  const landingReads: string[] = [];
  const claims = mock.fn(async (): Promise<EventLanding[]> => [...EVENT_LANDING_SLUGS]);
  const event = (slug: string) => ({ id: slug, slug, title: `Event ${slug}`, shortDesc: "Event description" });
  Module._load = function (request, ...args) {
    switch (request) {
      case "@/components/discovery/BelarusTripIdeas":
      case "@/components/event-page":
      case "@/components/event-page/SimilarEventsSection":
      case "server-only":
        return {};
      case "@/components/city/CityShell":
        return { CityShell: () => null };
      case "@/server/geo/findCityBySlug":
        return { findCityBySlug: async () => ({ id: "city-id" }) };
      case "@/components/city/EventLandingPage":
        return {
          EventLandingPage: () => null,
          generateEventLandingMetadata: async (_city: string, slug: string) => {
            landingReads.push(slug);
            return { title: `Landing ${slug}` };
          },
        };
      case "@/server/discovery/eventLandingAddresses":
        return {
          resolveEventLandingAddress: (city: string, segment: string) =>
            resolveEventLandingAddress(city, segment, claims),
        };
      case "@/server/services/events/eventSeoHistory":
        return {
          isDeletedEventPublicPath: async (_city: string, slug: string) => slug === "new-year",
          loadArchivedEventSeoPage: async (citySlug: string, slug: string) =>
            slug === "weekend" ? { ...event(slug), citySlug } : null,
        };
      case "@/lib/event/loadPublicActivityForCityPage":
        return {
          loadPublicActivityForCityPage: async (_city: string, slug: string) => {
            detailReads.push(slug);
            if (slug === "tomorrow") return { _redirectToSlug: "master-klass" };
            return slug === "today" || slug === "master-klass" ? event(slug) : null;
          },
        };
      default:
        return load.call(this, request, ...args);
    }
  };

  try {
    const { default: Page, generateMetadata } = require("../../app/(public)/[city]/events/[slugOrId]/page.tsx") as
      typeof import("../../app/(public)/[city]/events/[slugOrId]/page");
    const props = (slugOrId: string) => ({
      params: Promise.resolve({ city: "minsk", slugOrId }),
      searchParams: Promise.resolve({ utm_source: ["first", "second"] }),
    });
    for (const slug of ["today", "weekend", "master-klass"]) {
      const metadata = await generateMetadata(props(slug));
      assert.match(String(metadata.title), new RegExp(`^Event ${slug}`));
      assert.match(String(metadata.alternates?.canonical), new RegExp(`/minsk/events/${slug}$`));
    }
    await assert.rejects(() => generateMetadata(props("tomorrow")), {
      digest: "NEXT_REDIRECT;replace;/minsk/events/master-klass?utm_source=first&utm_source=second;308;",
    });
    await assert.rejects(() => generateMetadata(props("new-year")), { digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
    assert.equal(landingReads.length, 0);
    assert.deepEqual(detailReads, ["today", "weekend", "master-klass", "tomorrow", "new-year"]);
    assert.equal(claims.mock.callCount(), 4);

    claims.mock.mockImplementationOnce(async () => []);
    assert.deepEqual(await generateMetadata(props("today")), { title: "Landing today" });
    claims.mock.mockImplementationOnce(async () => []);
    assert.equal((await Page(props("today"))).props.landing, "today");
    assert.equal(detailReads.length, 5);

    const { default: ListingPage } = require("../../app/(public)/[city]/events/page.tsx") as
      typeof import("../../app/(public)/[city]/events/page");
    const legacy = {
      params: Promise.resolve({ city: "minsk" }),
      searchParams: Promise.resolve({ preset: "today", utm_source: ["first", "second"] }),
    };
    assert.deepEqual((await ListingPage(legacy)).props.searchParams, await legacy.searchParams);
    claims.mock.mockImplementationOnce(async () => []);
    await assert.rejects(() => ListingPage(legacy), {
      digest: "NEXT_REDIRECT;replace;/minsk/events/today?utm_source=first&utm_source=second;308;",
    });
  } finally {
    Module._load = load;
  }
});
