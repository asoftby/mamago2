/**
 * The public package page and the party order read the same component rows:
 * active (not archived), in catalogue order; included = not optional, add-ons through
 * the same projection the builder uses. The extra query runs for packages only.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { packageComponentRuleLabel } from "@/lib/birthday/packageComponentRules";
import { packageAddonDeltaLabel } from "@/lib/offer/offerPageFormat";
import { packageComponentRuleLabel as builderLabel } from "@/features/birthday/builder/lib/partyPriceView";

const source = readFileSync(join(__dirname, "offerPageData.ts"), "utf8");
assert.ok(source.includes('offer.productType === "PARTY_PACKAGE"\n    ? await prisma.packageComponent.findMany('), "packages only");
assert.ok(source.includes("where: { packageId: offer.id, archivedAt: null }"), "active rows only");
assert.ok(source.includes('orderBy: [{ position: "asc" }, { id: "asc" }]'), "same order as the party draft");
assert.ok(source.includes("rows.filter((row) => !row.isOptional)"), "included = non-optional, as partyDraft.service");
assert.ok(source.includes("projectPackageAddons(offer.id, offer.currency, rows, offer.details)"), "add-ons via the builder projection");
assert.ok(source.includes("take: 60"), "bounded");

const draft = readFileSync(join(process.cwd(), "src/server/birthday/partyDraft.service.ts"), "utf8");
assert.ok(draft.includes("components.filter(component => !component.isOptional)"), "order still snapshots non-optional rows");
assert.ok(draft.includes("where: { archivedAt: null }"));

assert.equal(builderLabel, packageComponentRuleLabel, "one wording for page and builder");
assert.equal(packageComponentRuleLabel("REQUIRED"), "Обязательный");
assert.equal(packageComponentRuleLabel(null), "Изменение по согласованию");

// Add-on surcharge: free reads «Бесплатно», unknown stays null («Цена по запросу»).
assert.equal(packageAddonDeltaLabel("0.00"), "Бесплатно");
assert.equal(packageAddonDeltaLabel(null), null);
assert.match(packageAddonDeltaLabel("40.00") ?? "", /^\+40,00/);
assert.ok(source.includes("priceDeltaLabel: packageAddonDeltaLabel(addon.priceDeltaByn)"));

// Birthday section banner: icon and text share a row on a phone, the button gets its own full-width row.
const shell = readFileSync(join(process.cwd(), "src/components/city/CityDiscoveryShell.tsx"), "utf8");
assert.ok(shell.includes("flex flex-wrap items-center gap-x-4 gap-y-4 sm:flex-nowrap"));
assert.ok(shell.includes("min-w-0 flex-1 basis-48"));
assert.ok(shell.includes("w-full shrink-0 items-center justify-center") && shell.includes("sm:w-auto"));

console.log("offer page package composition contract passed");
