import assert from "node:assert/strict";
import test from "node:test";
import { addonPriceLabel, packageAddonReviewState, parsePackageAddons, setAddonQuantity } from "./packageAddons";

import { packageAddonPriceAndDuration } from "@/lib/birthday/packageAddonPriceAndDuration";

const addon = { id: "a1", title: "Шары", category: "DECOR", priceDeltaByn: "15.00", durationMinutes: null, maxQuantity: 3 };

test("only contract-shaped add-ons are offered", () => {
  assert.deepEqual(parsePackageAddons(undefined), []);
  assert.deepEqual(parsePackageAddons([addon, { ...addon, maxQuantity: 0 }, { ...addon, id: "" }]), [addon]);
  assert.deepEqual(parsePackageAddons([{ ...addon, priceDeltaByn: "-5" }]), []);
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
  assert.deepEqual(parsePackageAddons([{ ...addon, durationMinutes: -1, priceDeltaByn: "9".repeat(400) }]), []);
  assert.deepEqual(parsePackageAddons([{ ...addon, maxQuantity: 101 }, { ...addon, durationMinutes: 1441 }]), []);
  assert.deepEqual(parsePackageAddons([{ ...addon, durationMinutes: 0 }]), [{ ...addon, durationMinutes: 0 }]);
  assert.equal(addonPriceLabel("15.25"), "+15,25 BYN");
});

test("changing one quantity preserves other services and the original selection", () => {
  const other = [{ addonId: "b", quantity: 2 }];
  const next = setAddonQuantity(other, addon, 2.8);
  assert.deepEqual(next, [...other, { addonId: "a1", quantity: 2 }]);
  assert.deepEqual(setAddonQuantity(next, addon, -1), other);
  assert.deepEqual(other, [{ addonId: "b", quantity: 2 }]);
});

test("stale, unavailable, unsupported and unreadable saved add-ons need explicit clear", () => {
  const revision = "a".repeat(64);
  const old = { packageId: "pkg", revision, baseDurationMinutes: 120,
    ...packageAddonPriceAndDuration([addon], [{ addonId: addon.id, quantity: 2 }]) };
  const anchor = { id: "pkg", productType: "PARTY_PACKAGE", packageAddonRevision: revision, packageAddons: [addon] };
  assert.equal(packageAddonReviewState(old, anchor, "PACKAGE").stale, false);
  for (const [offer, mode] of [
    [{ ...anchor, packageAddonRevision: "b".repeat(64) }, "PACKAGE"],
    [undefined, "PACKAGE"],
    [anchor, "HOME"],
    [{ ...anchor, packageAddons: [] }, "PACKAGE"],
    [{ ...anchor, id: "other" }, "PACKAGE"],
  ] as const) {
    const state = packageAddonReviewState(old, offer, mode);
    assert.equal(state.stale, true);
    assert.equal(state.hasSaved, true);
  }
  assert.equal(packageAddonReviewState({ legacy: true }, anchor, "PACKAGE").stale, true);
  assert.equal(packageAddonReviewState(null, anchor, "PACKAGE").stale, false);
  assert.equal(packageAddonReviewState(null, anchor, "PACKAGE").hasSaved, false);
});
