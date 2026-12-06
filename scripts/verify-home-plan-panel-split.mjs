// Run after the existing production webpack build. Validate emitted home entry
// chunks, not just import syntax; the route must still contain the async code.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { runInNewContext } from "node:vm";

const dist = resolve(process.env.NEXT_DIST_DIR || ".next");
const route = "/(public)/[city]/page";
const manifestFile = join(dist, "server/app", route + "_client-reference-manifest.js");
const context = {};
runInNewContext(readFileSync(manifestFile, "utf8"), context);
const manifest = context.__RSC_MANIFEST?.[route];
assert.ok(manifest?.clientModules, "Home client reference manifest missing");
assert.ok(Object.keys(manifest.clientModules).some((name) => name.endsWith("/src/components/MyPlanProvider.tsx")), "My Plan provider must remain in the home shell");
const build = JSON.parse(readFileSync(join(dist, "build-manifest.json"), "utf8"));
assert.ok(build.rootMainFiles?.length, "Root build chunks missing");
const initial = new Set([
  ...build.rootMainFiles,
  ...Object.values(manifest.clientModules).flatMap((module) => module.chunks || []),
].filter((file) => file.endsWith(".js")).map(decodeURIComponent));
assert.ok(initial.size > 0, "Home entry chunk list empty");

const markers = ["scenario-who", "scenario-save-hint"];
for (const file of initial) {
  const source = readFileSync(join(dist, file), "utf8");
  for (const marker of markers) {
    assert.ok(!source.includes(marker), `Day scenario code (${marker}) is still in initial home chunk: ${file}`);
  }
}

// Require both markers in emitted non-entry JS, so an absent marker/removed
// feature cannot accidentally turn the guard green.
const chunksDir = join(dist, "static/chunks");
const found = new Set();
for (const name of readdirSync(chunksDir, { recursive: true })) {
  if (!name.endsWith(".js") || initial.has(join("static/chunks", name))) continue;
  const source = readFileSync(join(chunksDir, name), "utf8");
  for (const marker of markers) if (source.includes(marker)) found.add(marker);
}
for (const marker of markers) {
  assert.ok(found.has(marker), `Expected async day scenario code not emitted: ${marker}`);
}
console.log(`PASS: no day scenario code in ${initial.size} initial home JS chunks; async implementation emitted`);
