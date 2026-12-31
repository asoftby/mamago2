import assert from "node:assert/strict";
import { statSync } from "node:fs";
import { isJournalPath } from "@/lib/intent";

import {
  DISCOVERY_INTENT_CONFIG,
  DISCOVERY_INTENT_ITEMS,
  PRIMARY_NAVIGATION_ITEMS,
} from "./discoveryIntentConfig";

// Инвариант: раздел не может одновременно быть кликабельным в primary
// navigation и помечен как «Скоро».
for (const item of DISCOVERY_INTENT_ITEMS) {
  assert.ok(
    !(item.comingSoon && item.navigationEnabled),
    `${item.id}: comingSoon: true requires navigationEnabled: false`,
  );
}

assert.deepEqual(
  PRIMARY_NAVIGATION_ITEMS.map((item) => item.label),
  ["Куда пойти", "Журнал", "Занятия", "Праздники"],
);
const journal = PRIMARY_NAVIGATION_ITEMS.find((item) => item.id === "journal");
assert.ok(journal);
assert.equal(journal.href("minsk"), "/minsk/blog");
assert.equal(journal.navigationEnabled, true);
assert.equal(journal.comingSoon, false);
assert.equal(isJournalPath("/minsk/blog"), true);
assert.equal(isJournalPath("/minsk/blog/how-to-play"), true);
assert.equal(isJournalPath("/minsk/events"), false);

// Релиз 2.0: «Куда пойти», «Занятия» и «Праздники» кликабельны, «Маршруты» — скоро.
for (const id of ["kuda", "classes", "birthday"] as const) {
  assert.equal(DISCOVERY_INTENT_CONFIG[id].navigationEnabled, true, `${id}.navigationEnabled`);
  assert.equal(DISCOVERY_INTENT_CONFIG[id].comingSoon, false, `${id}.comingSoon`);
}

for (const id of ["routes"] as const) {
  assert.equal(DISCOVERY_INTENT_CONFIG[id].navigationEnabled, false, `${id}.navigationEnabled`);
  assert.equal(DISCOVERY_INTENT_CONFIG[id].comingSoon, true, `${id}.comingSoon`);
}

// The chips render at 40px or less: a heavy source costs every page view (#1409).
for (const item of DISCOVERY_INTENT_ITEMS) {
  const bytes = statSync(`public${item.image}`).size;
  assert.ok(bytes < 20_000, `${item.id}: ${item.image} is ${bytes} bytes`);
}

console.log("discoveryIntentConfig.test.ts: OK");
