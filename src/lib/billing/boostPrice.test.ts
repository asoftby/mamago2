import assert from "node:assert/strict";
import { boostPrice } from "./boostOptions";

const prices = (base: number) => [[], ["a"], ["a", "b"], ["a", "b", "c", "d", "e", "f"], ["*"]].map((t) => boostPrice(base, t));
assert.deepEqual(prices(5), [5, 5, 6, 10, 10]);
assert.deepEqual(prices(12), [12, 12, 14.4, 24, 24]);
assert.deepEqual(prices(25), [25, 25, 30, 50, 50]);
console.log("boost price by reach: OK");
