/**
 * LX-11/LX-12: canonical classes listing, birthday indexability and the
 * flag-driven sitemap sections. Pure, no DB.
 * Запуск: pnpm exec tsx src/lib/seo/releaseSectionSeo.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { releaseSectionSitemapEntries, resolveLegacyProgramsListingRedirect } from "./releaseSectionSeo";
import { isPermanentlyNoindexPath } from "./indexingPolicy";
import { disabledFeatureForPagePath } from "@/lib/release/publicReleaseScope";

// /programs listing → /classes; details and non-city prefixes untouched.
assert.equal(resolveLegacyProgramsListingRedirect("/minsk/programs"), "/minsk/classes");
assert.equal(resolveLegacyProgramsListingRedirect("/grodno/programs/"), "/grodno/classes");
assert.equal(resolveLegacyProgramsListingRedirect("/minsk/programs/some-program"), null);
assert.equal(resolveLegacyProgramsListingRedirect("/routes/programs"), null);
assert.equal(resolveLegacyProgramsListingRedirect("/blog/programs"), null);
assert.equal(resolveLegacyProgramsListingRedirect("/minsk/classes"), null);

// Sitemap sections follow the flags on PROD; /programs is never listed.
const prod = { APP_ENV: "production" };
const paths = (env: Record<string, string>) => releaseSectionSitemapEntries("minsk", env).map((e) => e.path);
assert.deepEqual(paths(prod), []);
assert.deepEqual(paths({ ...prod, ENABLE_PUBLIC_CLASSES: "true" }), ["/minsk/classes"]);
assert.deepEqual(paths({ ...prod, ENABLE_PUBLIC_BIRTHDAY: "true" }), ["/minsk/birthday"]);
assert.deepEqual(paths({ ...prod, ENABLE_PUBLIC_CLASSES: "true", ENABLE_PUBLIC_BIRTHDAY: "true" }), ["/minsk/classes", "/minsk/birthday"]);
// Builder flag alone never lists or opens anything.
assert.deepEqual(paths({ ...prod, ENABLE_PUBLIC_BIRTHDAY_BUILDER: "true" }), []);

// Every path listed in the sitemap is actually served under the same flags
// (no sitemap URL can hit the release-scope 404).
for (const env of [prod, { ...prod, ENABLE_PUBLIC_CLASSES: "true" }, { ...prod, ENABLE_PUBLIC_BIRTHDAY: "true" }]) {
  for (const path of paths(env)) assert.equal(disabledFeatureForPagePath(path, env), null, path);
}
// While disabled, the proxy 404s /programs before the redirect can run.
assert.equal(disabledFeatureForPagePath("/minsk/programs", prod), "classes");

// Birthday listing is indexable; the builder stays noindex.
assert.equal(isPermanentlyNoindexPath("/minsk/birthday"), false);
assert.equal(isPermanentlyNoindexPath("/minsk/birthday/make"), true);

// Source contracts: the proxy runs the 404 gate before the classes redirect,
// the birthday page no longer forces noindex, sitemap uses the shared policy.
const proxy = readFileSync("src/proxy.ts", "utf8");
const gate = proxy.indexOf("disabledFeatureForPagePath(pathname)");
const redirect = proxy.indexOf("resolveLegacyProgramsListingRedirect(pathname)");
assert.ok(gate > 0 && redirect > gate, "release-scope 404 must precede the /programs redirect");
assert.match(proxy.slice(redirect, redirect + 400), /status: 301/);
assert.doesNotMatch(readFileSync("src/app/(public)/[city]/birthday/page.tsx", "utf8"), /PERMANENT_NOINDEX_ROBOTS/);
const sitemap = readFileSync("src/app/sitemap.ts", "utf8");
assert.match(sitemap, /releaseSectionSitemapEntries\(city\.slug\)/);
assert.doesNotMatch(sitemap, /type: "programs"/);

console.log("releaseSectionSeo: OK");
