import assert from "node:assert/strict";
import test from "node:test";
import {
  applyEventLandingParams,
  eventLandingPath,
  eventListingFilterHref,
  legacyEventLandingRedirect,
  parseEventLandingPath,
} from "./eventLandings";
import { buildNextPageParams } from "./kudaListingPagination";
import { getIntentFromPath, isDiscoveryListingPath, isPublicationDetailPath } from "@/lib/intent";
import { prestreamEventGone } from "@/lib/routing/prestreamEventGone";

test("short landing paths share prestream event lookup with normal and historical details", async () => {
  for (const city of ["minsk", "brest", "baranovichi", "city-2"]) {
    for (const slug of ["new-year", "today", "tomorrow", "weekend", "master-klass", "occasion", "when"]) {
      const path = `/${city}/events/${slug}`;
      for (const result of [{ kind: "gone" }, { kind: "redirect", path: `/${city}/events/another` }] as const) {
        assert.deepEqual(await prestreamEventGone({ pathname: path, method: "HEAD" }, async (requested) => {
          assert.equal(requested, path);
          return result;
        }), result);
      }
    }
  }

  for (const landing of ["new-year", "today", "tomorrow", "weekend"] as const) {
    const pathname = eventLandingPath("minsk", landing);
    assert.deepEqual(parseEventLandingPath(pathname), { city: "minsk", landing });
    assert.equal(getIntentFromPath(pathname), "kuda");
    assert.equal(isDiscoveryListingPath(pathname), false, "local saved filters cannot overwrite a shared URL");
  }
  for (const path of ["/minsk/events/master-klass", "/minsk/events/when", "/minsk/events/occasion"]) {
    assert.equal(parseEventLandingPath(path), null);
    assert.equal(isPublicationDetailPath(path), true);
  }
  for (const path of ["/minsk/events/when/today", "/minsk/events/occasion/new-year", "/belarus/events/today"]) {
    assert.equal(parseEventLandingPath(path), null);
  }
});

test("legacy redirects preserve repeated tracking parameters and avoid mixed or ambiguous filters", () => {
  assert.equal(
    legacyEventLandingRedirect("brest", new URLSearchParams("preset=TODAY&utm_source=a&utm_source=b&gclid=track")),
    "/brest/events/today?utm_source=a&utm_source=b&gclid=track",
  );
  for (const query of [
    "preset=today&age=3-5", "preset=today&explore=1", "preset=today&category=shows",
    "preset=tomorrow&preset=today", "when=today", "occasion=new-year", "preset=weekend&page=2",
  ]) {
    assert.equal(legacyEventLandingRedirect("minsk", new URLSearchParams(query)), null);
  }
  for (const city of ["belarus", "/outside.example", "minsk/..", "minsk?x="]) {
    assert.equal(legacyEventLandingRedirect(city, new URLSearchParams("preset=today")), null);
  }
});

test("filter writes and pagination preserve the route-owned filter and manual audience", () => {
  const path = "/minsk/events/today";
  const applied = applyEventLandingParams(new URLSearchParams("age=3-5&from=2025-12-01"), "today");
  assert.equal(applied.get("preset"), "today");
  assert.equal(applied.get("from"), null);
  assert.equal(eventListingFilterHref(path, applied), `${path}?age=3-5`);
  assert.equal(eventListingFilterHref(path, new URLSearchParams("age=3-5")), "/minsk/events?age=3-5");
  assert.equal(eventListingFilterHref(path, new URLSearchParams("preset=weekend")), "/minsk/events?preset=weekend");

  const next = buildNextPageParams("?age=3-5", { page: 2, citySlug: "minsk", pathname: path });
  assert.equal(next.toString(), "age=3-5&page=2&listingCity=minsk&landing=today");
  assert.equal(applyEventLandingParams(next, "today").get("preset"), "today");
});
