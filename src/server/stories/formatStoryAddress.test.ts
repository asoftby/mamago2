import assert from "node:assert/strict";
import { formatStoryAddress } from "./formatStoryAddress";

assert.equal(
  formatStoryAddress("Минск, ул. Мястровская 8, Минск, Минская область 220062", "Минск"),
  "г.Минск, ул.Мястровская, 8",
);
assert.equal(formatStoryAddress("г.Минск, ул.Мястровская, 8", "Минск"), "г.Минск, ул.Мястровская, 8");
assert.equal(formatStoryAddress("проспект Независимости 3/2, Минск, Беларусь", "Минск"), "г.Минск, проспект Независимости, 3/2");
assert.equal(formatStoryAddress("Кинотеатр 5", "Брест"), "г.Брест, Кинотеатр 5");
assert.equal(formatStoryAddress(null, null), undefined);
