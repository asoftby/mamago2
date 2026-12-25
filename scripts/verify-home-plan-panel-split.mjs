// Run after the existing production webpack build. Validate emitted home entry
// chunks, not just import syntax; the route must still contain the async code.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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

// Next's ReactLoadablePlugin emits this mapping from webpack's actual
// ImportDependency -> AsyncDependenciesBlock -> ChunkGroup graph. Do not
// search arbitrary non-entry files: another route may own the same markers.
const loadable = JSON.parse(readFileSync(join(dist, "react-loadable-manifest.json"), "utf8"));
const edge = loadable["features/my-plan/components/dayScenario/DayScenarioOverlay.tsx -> ./DayScenarioScreen"];
assert.ok(edge && edge.id != null && Array.isArray(edge.files), "Missing webpack import edge: DayScenarioOverlay -> DayScenarioScreen");
const deferred = [...new Set(edge.files.filter((file) => file.endsWith(".js")).map(decodeURIComponent))]
  .filter((file) => !initial.has(file));
assert.ok(deferred.length > 0, "My Plan import has no deferred JS chunks");
const sources = deferred.map((file) => readFileSync(join(dist, file), "utf8"));
for (const marker of markers) {
  assert.ok(sources.some((source) => source.includes(marker)), `Scenario marker missing from overlay import chunk group: ${marker}`);
}
console.log(`PASS: no day scenario code in ${initial.size} initial home JS chunks; webpack overlay import reaches scenario in ${deferred.length} deferred chunks`);
