import assert from "node:assert/strict";
import test from "node:test";
import { addonPriceLabel, parsePackageAddons, setAddonQuantity } from "./packageAddons";

const addon = { id: "a1", title: "Шары", category: "DECOR", priceDeltaByn: "15.00", durationMinutes: null, maxQuantity: 3 };

test("only contract-shaped add-ons are offered", () => {
  assert.deepEqual(parsePackageAddons(undefined), []);
  assert.deepEqual(parsePackageAddons([addon, { ...addon, maxQuantity: 0 }, { ...addon, id: "" }]), [addon]);
  assert.equal(parsePackageAddons([{ ...addon, priceDeltaByn: "-5" }])[0]?.priceDeltaByn, null);
});

test("an unknown price is not free", () => {
  assert.equal(addonPriceLabel(null), "Цена по запросу");
  assert.equal(addonPriceLabel("0.00"), "Бесплатно");
  assert.equal(addonPriceLabel("15.00"), "+15 BYN");
});

test("quantity stays whole and within the business limit", () => {
  assert.deepEqual(setAddonQuantity([], addon, 9), [{ addonId: "a1", quantity: 3 }]);
  assert.deepEqual(setAddonQuantity([{ addonId: "a1", quantity: 2 }], addon, 0), []);
  assert.deepEqual(setAddonQuantity([], addon, Number.NaN), []);
  const two = [{ addonId: "a1", quantity: 1 }, { addonId: "b", quantity: 1 }];
  assert.deepEqual(setAddonQuantity(two, addon, 2), [{ addonId: "a1", quantity: 2 }, { addonId: "b", quantity: 1 }]);
});

test("invalid limits and duplicate IDs cannot create ambiguous controls", () => {
  assert.deepEqual(parsePackageAddons([null, { ...addon, title: " " }, { ...addon, maxQuantity: 1.5 },
    { ...addon, maxQuantity: Number.MAX_SAFE_INTEGER + 1 }, addon, { ...addon, maxQuantity: 99 }]), [addon]);
  const [invalid] = parsePackageAddons([{ ...addon, durationMinutes: -1, priceDeltaByn: "9".repeat(400) }]);
  assert.equal(invalid.durationMinutes, null);
  assert.equal(addonPriceLabel(invalid.priceDeltaByn), "Цена по запросу");
  assert.equal(addonPriceLabel("15.25"), "+15,25 BYN");
});

test("changing one quantity preserves other services and the original selection", () => {
  const other = [{ addonId: "b", quantity: 2 }];
  const next = setAddonQuantity(other, addon, 2.8);
  assert.deepEqual(next, [...other, { addonId: "a1", quantity: 2 }]);
  assert.deepEqual(setAddonQuantity(next, addon, -1), other);
  assert.deepEqual(other, [{ addonId: "b", quantity: 2 }]);
});
