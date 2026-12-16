import assert from "node:assert/strict";
import { Prisma } from "@prisma/client";
import { projectPackageAddons } from "./packageAddonCatalog";

const addon = {
  id: "addon-a", title: "Дополнительные шары", category: "DECOR" as const,
  isOptional: true, priceDelta: new Prisma.Decimal("15.25"),
  addonMaxQuantity: 3, addonDurationMinutes: 10,
  removalPolicy: null, removalCreditByn: null,
};
const legacy = { ...addon, id: "legacy", addonMaxQuantity: null, addonDurationMinutes: null };
const included = { ...addon, id: "included", isOptional: false };
const free = { ...addon, id: "free", priceDelta: new Prisma.Decimal(0) };
const quote = { ...addon, id: "quote", priceDelta: null, addonDurationMinutes: null };
const result = projectPackageAddons("pkg", "BYN", [legacy, included, addon, free, quote]);
assert.deepEqual(result.packageAddons, [
  { id: addon.id, title: addon.title, category: addon.category, priceDeltaByn: "15.25", durationMinutes: 10, maxQuantity: 3 },
  { id: free.id, title: free.title, category: free.category, priceDeltaByn: "0.00", durationMinutes: 10, maxQuantity: 3 },
  { id: quote.id, title: quote.title, category: quote.category, priceDeltaByn: null, durationMinutes: null, maxQuantity: 3 },
]);
assert.match(result.packageAddonRevision!, /^[0-9a-f]{64}$/);
assert.equal(projectPackageAddons("pkg", "BYN", [addon, free, quote]).packageAddonRevision, result.packageAddonRevision);
assert.notEqual(projectPackageAddons("pkg2", "BYN", [addon, free, quote]).packageAddonRevision, result.packageAddonRevision);
assert.notEqual(projectPackageAddons("pkg", "BYN", [{ ...addon, addonMaxQuantity: 4 }, free, quote]).packageAddonRevision, result.packageAddonRevision);
assert.deepEqual(projectPackageAddons("pkg", "USD", [addon]), { packageAddons: [], packageAddonRevision: null });
assert.deepEqual(projectPackageAddons("pkg", "BYN", [{ ...addon, priceDelta: new Prisma.Decimal(-1) }, { ...addon, addonMaxQuantity: 101 }, legacy, included]), { packageAddons: [], packageAddonRevision: null });
console.log("PASS published configured package add-ons, free/unknown prices, revision and historical exclusion");
