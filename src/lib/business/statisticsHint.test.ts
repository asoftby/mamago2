import assert from "node:assert/strict";
import test from "node:test";
import { statisticsHint } from "./statisticsHint";

const base = { days: 7, impressions: 1000, opens: 200, contacts: 10, canBoost: true };

test("подсказка зависит от того, где теряются люди", () => {
  assert.equal(statisticsHint(base), null);
  assert.equal(statisticsHint({ ...base, impressions: 100 })?.action, "boost");
  assert.match(statisticsHint({ ...base, opens: 20 })!.text, /редко открывают/);
  assert.match(statisticsHint({ ...base, contacts: 0 })!.text, /не нажимают/);
});

test("без достаточных данных и без возможности продвижения молчим", () => {
  assert.equal(statisticsHint({ ...base, days: 1, impressions: 10 }), null);
  assert.equal(statisticsHint({ ...base, impressions: 0, opens: 0 }), null);
  assert.equal(statisticsHint({ ...base, impressions: 100, canBoost: false }), null);
});
