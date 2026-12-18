import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { IMPORT_PENDING_REVIEW_WHERE, MODERATION_PENDING_EVENT_WHERE } from "@/lib/admin/queuePredicates";
import { buildImportedObjectsWhere, WAITING_FOR_NORMALIZATION } from "./page";

// Channel posts that are saved but not normalized yet never appear in the open stages...
for (const stage of ["PENDING", "IN_PROGRESS"] as const) {
  assert.deepEqual(buildImportedObjectsWhere({ stage }).NOT, WAITING_FOR_NORMALIZATION, stage);
}
// ...but stay visible in the full list and in the finished stage.
assert.equal("NOT" in buildImportedObjectsWhere({ stage: "COMPLETED" }), false);
assert.equal("NOT" in buildImportedObjectsWhere({}), false);
assert.equal("NOT" in buildImportedObjectsWhere({ stage: undefined, sourceId: "s1" }), false);

// The exclusion is exactly "channel source AND not normalized yet": other sources are never hidden.
assert.deepEqual(WAITING_FOR_NORMALIZATION, { normalizeStatus: "PENDING", source: { type: "TELEGRAM_CHANNEL" } });

// Other filters keep working next to it.
assert.deepEqual(buildImportedObjectsWhere({ stage: "PENDING", sourceId: "s1", entityType: "EVENT" }), {
  reviewStatus: "PENDING",
  NOT: WAITING_FOR_NORMALIZATION,
  sourceId: "s1",
  entityTypeHint: "EVENT",
});

// Every inbox badge and list uses the same predicate, including alternate admin chrome.
assert.deepEqual(buildImportedObjectsWhere({ stage: "PENDING" }), IMPORT_PENDING_REVIEW_WHERE);
assert.deepEqual(IMPORT_PENDING_REVIEW_WHERE, {
  reviewStatus: "PENDING",
  NOT: { normalizeStatus: "PENDING", source: { type: "TELEGRAM_CHANNEL" } },
});
assert.deepEqual(MODERATION_PENDING_EVENT_WHERE, { type: "EVENT", status: "PENDING" });

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
assert.match(read("../../../../lib/admin/getImportPendingReviewCount.ts"), /where: IMPORT_PENDING_REVIEW_WHERE/);
assert.match(read("../../../../lib/admin/loadAdminNavCounts.ts"), /getImportPendingReviewCount\(\)/);
assert.match(read("./page.tsx"), /count\(\{ where: IMPORT_PENDING_REVIEW_WHERE \}\)/);
assert.match(read("../../../../lib/admin/getModerationNavCounts.ts"), /activity.count\(\{ where: MODERATION_PENDING_EVENT_WHERE \}\)/);
assert.match(read("../../moderation/queue/page.tsx"), /where: MODERATION_PENDING_EVENT_WHERE/);

console.log("review page waiting-for-normalization and queue parity tests: OK");
