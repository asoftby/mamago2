import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const source = readFileSync(new URL("./AdminProPriceEditor.tsx", import.meta.url), "utf8");

test("PRO editor submits the latest committed server version, not stale page props", () => {
  assert.match(source, /expectedPrice: committed\.price, expectedUpdatedAt: committed\.updatedAt/);
  assert.doesNotMatch(source, /expectedPrice: plan\.price/);
  assert.match(source, /setCommitted\(\{ price: result\.price, updatedAt: result\.updatedAt \}\)/);
  assert.match(source, /Текущая цена: \{committed\.price\}/);
  assert.match(source, /const busy = pending \|\| refreshing/);
  assert.match(source, /if \(busy \|\| conflict\) return/);
  assert.match(source, /response\.status === 409/);
  assert.match(source, /startTransition\(\(\) => router\.refresh\(\)\)/);
});
