import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  disabledFeatureForPagePath,
  isOfferSectionPublic,
  isPublicReleaseFeatureEnabled,
} from "./publicReleaseScope";

const off = {};
const on = {
  ENABLE_PUBLIC_CLASSES: "true", ENABLE_PUBLIC_BIRTHDAY: "true", ENABLE_PUBLIC_BIRTHDAY_BUILDER: "true",
  ENABLE_PUBLIC_CAMPS: "true", ENABLE_PUBLIC_PLACES_CATALOG: "true",
};

test("excluded features are off unless explicitly enabled", () => {
  for (const feature of ["classes", "birthday", "birthdayBuilder", "camps", "placesCatalog"] as const) {
    assert.equal(isPublicReleaseFeatureEnabled(feature, off), false);
    assert.equal(isPublicReleaseFeatureEnabled(feature, { ENABLE_PUBLIC_CLASSES: "1", ENABLE_PUBLIC_BIRTHDAY: "yes" }), false);
    assert.equal(isPublicReleaseFeatureEnabled(feature, on), true);
  }
});

test("DEV release scope exposes deferred features while PROD stays fail-closed", () => {
  const devEnv = { APP_ENV: "dev" };
  const prodEnv = { APP_ENV: "production" };
  for (const feature of ["classes", "birthday", "placesCatalog"] as const) {
    assert.equal(isPublicReleaseFeatureEnabled(feature, devEnv), true);
    assert.equal(isPublicReleaseFeatureEnabled(feature, prodEnv), false);
  }
  assert.equal(disabledFeatureForPagePath("/minsk/classes", devEnv), null);
  assert.equal(disabledFeatureForPagePath("/minsk/birthday", devEnv), null);
  assert.equal(disabledFeatureForPagePath("/minsk/classes", prodEnv), "classes");
  assert.equal(disabledFeatureForPagePath("/minsk/birthday", prodEnv), "birthday");
});

test("gated page paths answer 404 while their feature is off", () => {
  for (const [path, feature] of [
    ["/minsk/classes", "classes"],
    ["/minsk/classes/dance", "classes"],
    ["/grodno/programs", "classes"],
    ["/minsk/programs/some-program", "classes"],
    ["/minsk/birthday", "birthday"],
    ["/minsk/birthday/make", "birthday"],
  ] as const) {
    assert.equal(disabledFeatureForPagePath(path, off), feature, path);
    assert.equal(disabledFeatureForPagePath(path, on), null, path);
  }
});

test("allowed scenarios are never gated", () => {
  for (const path of [
    "/", "/minsk", "/minsk/events/some-event", "/minsk/places/some-place", "/places/legacy-id",
    "/minsk/blog/article", "/blog/classes", "/minsk/kuda", "/minsk/where-to-go", "/minsk/search",
    "/minsk/offers/some-offer", "/me", "/me/plan", "/me/bookings", "/business/dashboard",
    "/admin", "/offers/classes", "/search/birthday",
    // LX-07: the parent's existing orders stay reachable after a switch-off.
    "/me/birthdays", "/me/birthdays/abc",
  ]) {
    assert.equal(disabledFeatureForPagePath(path, off), null, path);
  }
});

test("offer sections: programs and birthday follow their features, the rest stay public", () => {
  assert.equal(isOfferSectionPublic("programs", off), false);
  assert.equal(isOfferSectionPublic("birthday", off), false);
  for (const section of ["services", "events"]) assert.equal(isOfferSectionPublic(section, off), true);
  assert.equal(isOfferSectionPublic("camps", off), false);
  assert.equal(isOfferSectionPublic("camps", { ENABLE_PUBLIC_CAMPS: "true" }), true);
  assert.equal(isOfferSectionPublic("programs", on), true);
  assert.equal(isOfferSectionPublic("birthday", on), true);
});

test("deferred routes are noindex and discovery stays gated, while direct links remain allowed", () => {
  const src = (p: string) => readFileSync(p, "utf8");
  assert.match(src("src/proxy.ts"), /disabledFeatureForPagePath\(params\.pathname\)/);
  assert.doesNotMatch(src("src/proxy.ts"), /disabledFeatureForPagePath\(pathname\)[\s\S]*status: 404/);
  // Page-related APIs retain their own published-status, validation and ACL checks.
  // A disabled navigation section must not cause unconditional API 404.
  for (const path of [
    "src/app/api/public/birthday/catalog/route.ts",
    "src/app/api/public/birthday/availability/route.ts",
    "src/app/api/public/party-availability/route.ts",
    "src/app/api/public/discovery/class-chips/route.ts",
    "src/app/api/public/offers/[id]/reserve/route.ts",
    "src/app/api/public/offers/[id]/slots/route.ts",
  ]) {
    assert.doesNotMatch(src(path), /releaseScopeApiGuard/, path);
  }
  assert.match(src("src/app/api/public/offers/[id]/slots/route.ts"), /getPublicPublishedOfferWhere/);
  assert.match(src("src/app/api/parent/parties/route.ts"), /getCurrentUser/);
  assert.match(src("src/app/api/parent/parties/[id]/route.ts"), /readPartyOrder\(user\.id, id\)/);
  const sitemap = src("src/app/sitemap.ts");
  assert.match(sitemap, /if \(classesPublic\)/);
  assert.match(sitemap, /if \(placesCatalogPublic\) try/);
  assert.match(sitemap, /getReleaseScopedPublicOfferWhere\(\)/);
  assert.match(src("src/features/city-home/config/homeSectionAvailability.ts"), /isPublicReleaseFeatureEnabled\("classes", env\)/);
  assert.match(src("src/app/(public)/[city]/offers/[slug]/page.tsx"), /isOfferPubliclyVisible\(offer\)/);
  assert.match(src("src/app/api/search/route.ts"), /getReleaseScopedPublicOfferWhere\(\)/);
});

test("public offer detail/search/sitemap consistently rely on productType visibility", () => {
  const source = (path: string) => readFileSync(path, "utf8");
  const page = source("src/app/(public)/[city]/offers/[slug]/page.tsx");
  const search = source("src/app/api/search/route.ts");
  const sitemap = source("src/app/sitemap.ts");
  assert.match(page, /isOfferPubliclyVisible\(offer\)/);
  assert.match(page, /isOfferTypeInPublicReleaseScope\(offer\.productType\)/);
  assert.doesNotMatch(page, /isOfferSectionPublic\(getOfferPublicSection\(offer\)\)/);
  assert.match(search, /getReleaseScopedPublicOfferWhere\(\)/);
  assert.doesNotMatch(search, /offers\.filter\(x => isOfferSectionPublic/);
  assert.match(sitemap, /getReleaseScopedPublicOfferWhere\(\)/);
  assert.doesNotMatch(sitemap, /isOfferSectionPublic\(getOfferPublicSection/);
  assert.match(source("src/lib/offer/offerPageData.ts"), /getPublicPublishedOfferWhere\(\)/);
  assert.match(source("src/server/services/booking/booking.service.ts"), /getPublicPublishedOfferWhere\(\)/);
  // Direct-link actions must share the publication-only predicate, while search stays gated.
  const priceQuote = source("src/app/api/public/offers/[id]/price-quote/route.ts");
  assert.match(priceQuote, /getPublicPublishedOfferWhere\(\)/);
  assert.doesNotMatch(priceQuote, /getReleaseScopedPublicOfferWhere/);
  const planService = source("src/server/services/plan.service.ts");
  assert.match(planService, /getPublicPublishedOfferWhere\(\)/);
  assert.doesNotMatch(planService, /getReleaseScopedPublicOfferWhere/);
  const submit = source("src/app/api/parent/parties/[id]/submit/route.ts");
  assert.doesNotMatch(submit, /isDeferredPublicFeatureEnabled/);
  assert.match(submit, /getCurrentUser\(\)/);
  assert.match(submit, /submitPartyAnchor\(user\.id, id, input\.version, key\)/);
});

test("LX-06: builder needs the catalogue and its own flag; catalogue can launch alone", () => {
  const prod = { APP_ENV: "production" };
  const catalogue = { ...prod, ENABLE_PUBLIC_BIRTHDAY: "true" };
  const builderOnly = { ...prod, ENABLE_PUBLIC_BIRTHDAY_BUILDER: "true" };
  const both = { ...catalogue, ENABLE_PUBLIC_BIRTHDAY_BUILDER: "true" };
  assert.equal(isPublicReleaseFeatureEnabled("birthday", catalogue), true);
  assert.equal(isPublicReleaseFeatureEnabled("birthdayBuilder", catalogue), false);
  assert.equal(isPublicReleaseFeatureEnabled("birthdayBuilder", builderOnly), false, "builder without catalogue stays off");
  assert.equal(isPublicReleaseFeatureEnabled("birthdayBuilder", both), true);
  assert.equal(disabledFeatureForPagePath("/minsk/birthday", catalogue), null);
  assert.equal(disabledFeatureForPagePath("/minsk/birthday/make", catalogue), "birthdayBuilder");
  assert.equal(disabledFeatureForPagePath("/minsk/birthday/make", both), null);
  assert.equal(disabledFeatureForPagePath("/minsk/birthday/make", builderOnly), "birthday");
  assert.equal(isPublicReleaseFeatureEnabled("birthdayBuilder", { APP_ENV: "dev" }), true);
});

test("LX-08: APP_ENV=production flag matrix keeps every surface consistent", () => {
  const prod = { APP_ENV: "production" };
  const cases: Array<[string, Record<string, string>, Record<string, boolean>]> = [
    ["all off", {}, { classes: false, camps: false, birthday: false, birthdayBuilder: false }],
    ["classes", { ENABLE_PUBLIC_CLASSES: "true" }, { classes: true, camps: false, birthday: false, birthdayBuilder: false }],
    ["camps", { ENABLE_PUBLIC_CAMPS: "true" }, { classes: false, camps: true, birthday: false, birthdayBuilder: false }],
    ["birthday", { ENABLE_PUBLIC_BIRTHDAY: "true" }, { classes: false, camps: false, birthday: true, birthdayBuilder: false }],
    ["birthday+builder", { ENABLE_PUBLIC_BIRTHDAY: "true", ENABLE_PUBLIC_BIRTHDAY_BUILDER: "true" }, { classes: false, camps: false, birthday: true, birthdayBuilder: true }],
    ["all", on, { classes: true, camps: true, birthday: true, birthdayBuilder: true }],
  ];
  for (const [name, flags, expected] of cases) {
    const env = { ...prod, ...flags };
    for (const [feature, value] of Object.entries(expected)) {
      assert.equal(isPublicReleaseFeatureEnabled(feature as never, env), value, `${name}: ${feature}`);
    }
    assert.equal(disabledFeatureForPagePath("/minsk/classes", env) === null, expected.classes, `${name}: /classes`);
    assert.equal(disabledFeatureForPagePath("/minsk/programs", env) === null, expected.classes, `${name}: /programs`);
    assert.equal(disabledFeatureForPagePath("/minsk/birthday", env) === null, expected.birthday, `${name}: /birthday`);
    assert.equal(disabledFeatureForPagePath("/minsk/birthday/make", env) === null, expected.birthdayBuilder, `${name}: /make`);
    assert.equal(isOfferSectionPublic("programs", env), expected.classes, `${name}: programs offers`);
    assert.equal(isOfferSectionPublic("camps", env), expected.camps, `${name}: camp offers`);
    assert.equal(isOfferSectionPublic("birthday", env), expected.birthday, `${name}: party offers`);
    assert.equal(disabledFeatureForPagePath("/me/birthdays", env), null, `${name}: existing orders`);
  }
});

test("LX-07: switch-off closes new party requests but keeps in-flight orders working", () => {
  const src = (p: string) => readFileSync(p, "utf8");
  // New requests: create, edit draft, submit, candidates, saved offers, builder page.
  for (const path of [
    "src/app/api/parent/parties/route.ts",
    "src/app/api/parent/parties/[id]/submit/route.ts",
    "src/app/api/parent/parties/[id]/candidates/route.ts",
    "src/app/api/parent/parties/saved-offers/route.ts",
    "src/app/(birthday-make)/[city]/birthday/make/layout.tsx",
  ]) {
    assert.match(src(path), /isDeferredPublicFeatureEnabled\("birthdayBuilder"\)/, path);
  }
  assert.match(src("src/app/api/parent/parties/[id]/route.ts"),
    /export async function PATCH[\s\S]*isDeferredPublicFeatureEnabled\("birthdayBuilder"\)/);
  // In-flight orders: reading, cancel, quote decisions, business processing, cron.
  const inFlight = [
    "src/app/api/parent/parties/[id]/cancel/route.ts",
    "src/app/api/parent/parties/[id]/quotes/[quoteId]/accept/route.ts",
    "src/app/api/parent/parties/[id]/quotes/[quoteId]/reject/route.ts",
    "src/app/api/business/party-requests/route.ts",
    "src/app/api/business/party-requests/[id]/respond/route.ts",
    "src/app/api/business/party-requests/[id]/confirm/route.ts",
    "src/app/api/business/party-requests/[id]/prepaid/route.ts",
    "src/app/api/business/party-requests/[id]/resolve/route.ts",
    "src/app/api/business/party-requests/[id]/units/route.ts",
    "src/app/api/cron/party-outbox/route.ts",
  ];
  for (const path of inFlight) {
    assert.doesNotMatch(src(path), /isDeferredPublicFeatureEnabled|releaseScopeApiGuard|isPublicReleaseFeatureEnabled/, path);
  }
  const read = src("src/app/api/parent/parties/[id]/route.ts");
  assert.doesNotMatch(read.slice(read.indexOf("export async function GET"), read.indexOf("export async function PATCH")),
    /isDeferredPublicFeatureEnabled/, "GET of an existing order must not be gated");
});
