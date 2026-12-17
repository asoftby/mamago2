import assert from "node:assert/strict";
import { defaultFilters } from "@/features/filters/discovery/discoveryFilterParams";
import { citySwitchFilters, selectCatalogCity } from "./selectCatalogCity";
import { readTerritoryCookieClient } from "../territory/territoryCookie";
import { resolveCityContext } from "./resolveCityContext";

const previous = Object.getOwnPropertyDescriptor(globalThis, "document");
Object.defineProperty(globalThis, "document", { configurable: true, value: { cookie: "mg_territory=minsk" } });
try {
  for (const target of [undefined, "/brest/events", "/brest/blog/category/news"]) {
    document.cookie = "mg_territory=minsk";
    let stored = "minsk";
    let pushes = 0;
    selectCatalogCity("brest", target, (url, options) => {
      pushes++;
      assert.equal(readTerritoryCookieClient(), "brest");
      assert.equal(stored, "brest");
      assert.equal(url, target ?? "/brest");
      assert.equal(options?.scroll, target ? false : undefined);
    }, slug => { stored = slug; });
    assert.equal(pushes, 1);
    const preferredCitySlug = readTerritoryCookieClient();
    const allowedCitySlugs = ["minsk", "brest"];
    assert.equal(resolveCityContext({ pathname: "/minsk/events", preferredCitySlug, allowedCitySlugs }).citySlug, "minsk");
    assert.equal(resolveCityContext({ pathname: "/", preferredCitySlug, allowedCitySlugs }).citySlug, "brest");
    assert.equal(readTerritoryCookieClient(), "brest");
  }
} finally {
  if (previous) Object.defineProperty(globalThis, "document", previous);
  else Reflect.deleteProperty(globalThis, "document");
}

const draft = { ...defaultFilters, age: ["3-5"], whenPreset: "WEEKEND" as const,
  metro: "east", district: "central", nearby: true, free: true };
assert.deepEqual(citySwitchFilters(draft, true), { ...draft, metro: null, district: null, nearby: false });
assert.equal(citySwitchFilters(draft, false), draft);
assert.equal(draft.metro, "east");
