import assert from "node:assert/strict";
import { boostPrice } from "./boostOptions";

const prices = (base: number) => [[], ["a"], ["a", "b"], ["a", "b", "c", "d", "e", "f"], ["*"]].map((t) => boostPrice(base, t));
assert.deepEqual(prices(5), [5, 5, 5, 5, 5]);
assert.deepEqual(prices(12), [12, 12, 12, 12, 12]);
assert.deepEqual(prices(25), [25, 25, 25, 25, 25]);
console.log("boost price by reach: OK");
