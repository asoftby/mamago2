import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const route = readFileSync("src/app/api/cron/party-outbox/route.ts", "utf8");
const health = readFileSync("src/server/birthday/partyDeliveryHealth.service.ts", "utf8");

const authorized = route.indexOf("if (rejected) return rejected;");
const metrics = route.indexOf("getPartyDeliveryHealth()");
assert.ok(authorized >= 0 && metrics > authorized,
  "party delivery health must be exposed only after cron auth");
assert.ok(metrics > route.indexOf("dispatchPartyOutbox()"),
  "health must reflect the latest dispatch attempt");
for (const invariant of [
  'status: "FAILED", attempts: { gte: 5 }, updatedAt: { gte: failedSince }',
  'status: "PENDING", createdAt: { lt: staleBefore }',
  'status: "FAILED", updatedAt: { gte: failedSince }',
  'path: ["source"], equals: "PARTY_OUTBOX"',
  'channel: { in: ["EMAIL", "TELEGRAM"] }',
]) {
  assert.ok(health.includes(invariant), "missing delivery health check: " + invariant);
}
// Only the metrics read path is checked for PII/raw errors. The reconcile
// writer below it legitimately stamps a constant reason code into
// errorMessage ("STALE_PENDING_RECONCILED"), which is not a raw error.
const metricsStart = health.indexOf("export async function getPartyDeliveryHealth");
const metricsEnd = health.indexOf("\nexport ", metricsStart + 1);
assert.ok(metricsStart >= 0, "getPartyDeliveryHealth must exist");
const metricsBody = health.slice(metricsStart, metricsEnd < 0 ? undefined : metricsEnd);
assert.ok(!/contactPhone|customerPhone|chatId|botToken|errorMessage/.test(metricsBody),
  "health metrics must not include personal data or raw errors");
const reconcile = health.slice(health.indexOf("export async function reconcileStalePartyDeliveries"));
for (const match of reconcile.matchAll(/errorMessage:\s*([^,}\n]+)/g)) {
  assert.match(match[1].trim(), /^"[A-Z_]+"$/, "reconcile may only write a constant reason code to errorMessage");
}
assert.ok(route.includes("deliveryHealth.requiresAttention"),
  "operator must be alerted when party deliveries require reconciliation");
console.log("partyDeliveryHealth.contract.test.ts: OK");
