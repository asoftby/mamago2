import assert from "node:assert/strict";
import { evaluateModerationQueueStale } from "./moderationQueueStale";
import { evaluateDbDegraded } from "./dbDegraded";
import { evaluateDetectorStale } from "./detectorStale";
import { evaluateGlobalNoindex } from "./globalNoindex";
import { evaluateHealthEndpoint } from "./healthEndpoint";
import { evaluateImportSourceFailed } from "./importSourceFailed";
import { evaluateSitemapUnavailable } from "./sitemapUnavailable";

const date = new Date("2026-12-03T22:27:22.775Z");
const now = new Date("2026-12-07T08:00:00Z");
const queues = [
  { key: "place", label: "Places", oldestPendingAt: date },
  { key: "place_revision", label: "Place revisions", oldestPendingAt: date },
  { key: "event", label: "Events", oldestPendingAt: date },
  { key: "offer", label: "Offers", oldestPendingAt: date },
];
const moderation = evaluateModerationQueueStale({ now, queues }).signals;
assert.deepEqual(moderation.map(s => s.title), [
  "Просрочена модерация мест", "Просрочена модерация изменений мест",
  "Просрочена модерация событий", "Просрочена модерация предложений",
]);
assert.equal(moderation[2].fingerprint, "moderation.queue_stale:event");
assert.equal(moderation[2].severity, "WARNING");
assert.equal(moderation[2].detailsUrl, "/admin/moderation/queue");
assert.match(moderation[2].summary!, /04\.12\.2026, 01:27/);
assert.match(moderation[2].summary!, /48 часов/);
assert.equal(evaluateModerationQueueStale({
  now: new Date(date.getTime() + 48 * 3600000), queues,
}).signals.length, 0);

const health = evaluateHealthEndpoint({ kind: "network_error", message: "ECONNREFUSED" }).signals[0];
assert.deepEqual(health.payload, { message: "ECONNREFUSED" });
assert.doesNotMatch(health.summary!, /ECONNREFUSED/);
const sitemap = evaluateSitemapUnavailable({ kind: "network_error", message: "ECONNRESET" }).signals[0];
assert.deepEqual(sitemap.payload, { message: "ECONNRESET" });
const source = evaluateImportSourceFailed({ outcomes: [
  { sourceId: "test", sourceName: "family.by", status: "FAILED", finishedAt: date, errorMessage: "test error" },
] }).signals[0];
assert.deepEqual(source.payload, { errorMessage: "test error" });
assert.match(source.summary!, /04\.12\.2026, 01:27/);
const signals = [
  ...moderation, health, sitemap, source,
  ...evaluateDbDegraded({ latencyMs: 701, connectionCount: 90, maxConnections: 100, connectionCapacityPct: 90 }).signals,
  ...evaluateDetectorStale({ now, workerStartedAt: date, targets: [{ name: "health_endpoint", intervalSec: 60, lastOkAt: date }] }).signals,
  ...evaluateGlobalNoindex({ robotsTxt: "User-agent: *\nDisallow: /", homepageHtml: "", homepageXRobotsTag: null }).signals,
];
assert.equal(signals.length, 11);
for (const signal of signals) {
  assert.match(signal.title, /[А-Яа-яЁё]/);
  assert.match(signal.summary!, /[А-Яа-яЁё]/);
}
console.log("Локализация системных уведомлений: OK");
