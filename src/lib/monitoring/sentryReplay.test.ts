import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Session Replay must stay out of the start-up path (#1409), and must keep masking.
const config = readFileSync("sentry.client.config.ts", "utf8");
const init = config.slice(config.indexOf("Sentry.init("), config.indexOf("function addSessionReplay"));
assert.ok(!init.includes("replayIntegration"), "replay must not be part of Sentry.init");
assert.ok(config.includes('import("@/lib/monitoring/sentryReplay")'));
assert.ok(config.includes("maskAllText: true") && config.includes("blockAllMedia: true"));

console.log("sentryReplay.test.ts: OK");
