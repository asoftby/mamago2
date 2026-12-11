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
