import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { spawnSync } from "node:child_process";
import { test } from "node:test";

const route = "/(public)/[city]/page";
const edge = "features/my-plan/components/dayScenario/DayScenarioOverlay.tsx -> ./DayScenarioScreen";

function fixture(mode) {
  const dist = mkdtempSync(join(tmpdir(), "plan-split-test-"));
  function write(path, content) {
    const file = join(dist, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, typeof content === "string" ? content : JSON.stringify(content));
  }
  try {
    write("server/app" + route + "_client-reference-manifest.js", "globalThis.__RSC_MANIFEST = " + JSON.stringify({
      [route]: { clientModules: { "/app/src/components/MyPlanProvider.tsx": { chunks: ["1", "static/chunks/home.js"] } } },
    }));
    write("build-manifest.json", { rootMainFiles: ["static/chunks/root.js"] });
    write("static/chunks/root.js", "root");
    write("static/chunks/home.js", mode === "eager" ? "scenario-who" : "home");
    write("static/chunks/panel.js", mode === "wrong-group" ? "unrelated panel" : "scenario-who scenario-save-hint");
    write("static/chunks/unrelated.js", "scenario-who scenario-save-hint");
    write("react-loadable-manifest.json", mode === "disconnected" ? {} : {
      [edge]: { id: 2, files: [mode === "no-deferred" ? "static/chunks/home.js" : "static/chunks/panel.js"] },
    });
    const result = spawnSync(process.execPath, ["scripts/verify-home-plan-panel-split.mjs"], {
      env: { ...process.env, NEXT_DIST_DIR: dist }, encoding: "utf8",
    });
    assert.ifError(result.error);
    return result;
  } finally {
    rmSync(dist, { recursive: true, force: true });
  }
}

test("connected deferred panel passes", () => assert.equal(fixture("valid").status, 0));
for (const [mode, error] of [
  ["eager", /still in initial home chunk/],
  ["disconnected", /Missing webpack import edge/],
  ["wrong-group", /Scenario marker missing from overlay import chunk group/],
  ["no-deferred", /no deferred JS chunks/],
]) {
  test(mode + " fails even if another chunk contains the scenario", () => {
    const result = fixture(mode);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, error);
  });
}
