import assert from "node:assert/strict";
import { packageAddonPriceAndDuration } from "./packageAddonPriceAndDuration";

const a = { id: "a", title: "Шары", category: "DECOR", priceDeltaByn: "0.10", durationMinutes: 5, maxQuantity: 3 };
const b = { id: "b", title: "Фото", category: "PHOTO", priceDeltaByn: "10.25", durationMinutes: 15, maxQuantity: 2 };
const c = { id: "c", title: "Шоу", category: "SHOW", priceDeltaByn: null, durationMinutes: null, maxQuantity: 1 };
const free = { ...a, id: "free", priceDeltaByn: "0.00" };

const result = packageAddonPriceAndDuration([a, b, free], [
  { addonId: "a", quantity: 3 }, { addonId: "b", quantity: 2 }, { addonId: "free", quantity: 1 },
]);
assert.equal(result.totalPriceByn, "20.80");
assert.equal(result.totalDurationMinutes, 50);
assert.equal(result.lines[0].linePriceByn, "0.30");
assert.equal(result.lines[1].lineDurationMinutes, 30);
assert.equal(result.lines[2].linePriceByn, "0.00");
const unknown = packageAddonPriceAndDuration([a, c], [{ addonId: "a", quantity: 2 }, { addonId: "c", quantity: 1 }]);
assert.equal(unknown.knownPriceByn, "0.20");
assert.equal(unknown.knownDurationMinutes, 10);
assert.equal(unknown.totalPriceByn, null);
assert.equal(unknown.totalDurationMinutes, null);
assert.equal(unknown.unknownPriceCount, 1);
assert.equal(unknown.unknownDurationCount, 1);
assert.equal(packageAddonPriceAndDuration([a], []).totalPriceByn, "0.00");
for (const selections of [
  [{ addonId: "a", quantity: 4 }], [{ addonId: "a", quantity: 0 }],
  [{ addonId: "a", quantity: 1.5 }], [{ addonId: "foreign", quantity: 1 }],
  [{ addonId: "a", quantity: 1 }, { addonId: "a", quantity: 2 }],
]) assert.throws(() => packageAddonPriceAndDuration([a], selections));
assert.throws(() => packageAddonPriceAndDuration([a, a], [{ addonId: "a", quantity: 1 }]));
assert.throws(() => packageAddonPriceAndDuration([{ ...a, priceDeltaByn: "-1" }], [{ addonId: "a", quantity: 1 }]));
console.log("PASS exact per-unit cost/duration, zero/unknown, duplicate, foreign and limit rejection");
