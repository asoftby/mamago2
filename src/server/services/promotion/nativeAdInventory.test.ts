import assert from "node:assert/strict";
import { test } from "node:test";
import { estimateNativeAdInventory, type NativeAdInventoryInput } from "./nativeAdInventory";
import { calculateNativeAdQuote } from "./nativeAdQuote";

const input: NativeAdInventoryInput = {
  days: 7,
  windows: [800, 750, 900, 850].map(eligibleUnique => ({ visitors: 1000, eligibleUnique })),
  reserveBasisPoints: 2000,
  policyCapacity: 700,
  committedReach: 60,
};

test("uses measured distinct eligible reach, policy ceiling, reserve and commitments", () => {
  const inventory = estimateNativeAdInventory(input);
  assert.deepEqual(inventory, { days: 7, estimatedReachMin: 640, estimatedReachMax: 640, availableGuaranteedReach: 500 });
  assert.ok(inventory);
  assert.equal(calculateNativeAdQuote({ days: 7, requestedReach: 500, inventory, tariff: { kind: "test" } }).guaranteedReach, 500);
  assert.throws(() => calculateNativeAdQuote({ days: 7, requestedReach: 501, inventory, tariff: { kind: "test" } }));
});
test("rejects incomplete or inconsistent evidence", () => {
  assert.equal(estimateNativeAdInventory({ ...input, windows: input.windows.slice(0, 3) }), null);
  assert.equal(estimateNativeAdInventory({ ...input, windows: [{ visitors: 100, eligibleUnique: 101 }, ...input.windows.slice(1)] }), null);
  assert.throws(() => estimateNativeAdInventory({ ...input, reserveBasisPoints: 0 }));
  assert.throws(() => estimateNativeAdInventory({ ...input, committedReach: -1 }));
});
test("no overselling with low traffic or existing commitments", () => {
  assert.equal(estimateNativeAdInventory({ ...input, committedReach: 1000 })?.availableGuaranteedReach, 0);
  assert.equal(estimateNativeAdInventory({ ...input, policyCapacity: 0 })?.availableGuaranteedReach, 0);
  assert.equal(estimateNativeAdInventory({ ...input, policyCapacity: 1, reserveBasisPoints: 1, committedReach: 0 })?.availableGuaranteedReach, 0);
});
