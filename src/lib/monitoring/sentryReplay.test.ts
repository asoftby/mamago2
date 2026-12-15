import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Session Replay must stay out of the start-up path (#1409), and must keep masking.
const config = readFileSync("sentry.client.config.ts", "utf8");
const init = config.slice(config.indexOf("Sentry.init("), config.indexOf("function addSessionReplay"));
assert.ok(!init.includes("replayIntegration"), "replay must not be part of Sentry.init");
assert.ok(config.includes('import("@/lib/monitoring/sentryReplay")'));
assert.ok(config.includes("maskAllText: true") && config.includes("blockAllMedia: true"));

assert.ok(config.includes("requestIdleCallback(addSessionReplay, { timeout: 2000 })"), "idle scheduling must have a timeout");
assert.ok(config.includes("setTimeout(addSessionReplay, 2000)"), "fallback for browsers without idle callback");
assert.ok(config.includes(".catch(() => {"), "replay load failure must be handled");
assert.ok(config.includes('Sentry.captureMessage("Deferred Session Replay failed to initialize", "warning")'));
assert.ok(config.includes("Sentry.addIntegration(replayIntegration("));

console.log("sentryReplay.test.ts: OK");
