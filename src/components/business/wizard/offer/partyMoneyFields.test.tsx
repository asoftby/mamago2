import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { getDefaultFormData } from "./defaults";
import { MONEY_FORMAT_ERROR } from "@/lib/money/parseMoney";
import { PackageComponentsEditor } from "./components/PackageComponentsEditor";
import type { OfferFormData, PackageComponentFormRow } from "./types";

// eslint-disable-next-line @typescript-eslint/no-require-imports
require.extensions[".css"] = () => {};
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { Step5Pricing } = require("./steps/Step5Pricing") as typeof import("./steps/Step5Pricing");

function pricing(patch: Partial<OfferFormData>) {
  const data = { ...getDefaultFormData("place-id"), offerWizardType: "SINGLE" as const, pricingMode: "single" as const, ...patch };
  return renderToStaticMarkup(createElement(Step5Pricing, { data, onChange: () => undefined, isEditable: true, hideCta: true }));
}

// Party: the error is shown under the price field for an invalid amount, not for a valid or empty one.
const invalid = pricing({ productType: "PARTY_SERVICE", singlePrice: "0,001" });
assert.ok(invalid.includes(MONEY_FORMAT_ERROR));
assert.ok(invalid.includes('aria-describedby="singlePrice-error"'));
assert.ok(invalid.indexOf('id="singlePrice"') < invalid.indexOf('id="singlePrice-error"'));
assert.ok(!pricing({ productType: "PARTY_SERVICE", singlePrice: "120,50" }).includes(MONEY_FORMAT_ERROR));
assert.ok(!pricing({ productType: "PARTY_SERVICE", singlePrice: "" }).includes(MONEY_FORMAT_ERROR));
// Classes and other offers keep their previous behaviour (no new error, no input mode change).
const legacy = pricing({ productType: "ONE_TIME_ACTIVITY", singlePrice: "0" });
assert.ok(!legacy.includes(MONEY_FORMAT_ERROR));
assert.ok(!legacy.includes('inputMode="decimal"'));

function editor(rows: PackageComponentFormRow[]) {
  return renderToStaticMarkup(createElement(PackageComponentsEditor, { rows, disabled: false, onChange: () => undefined }));
}
const addon = (priceDeltaByn: string | null): PackageComponentFormRow => ({
  title: "Аквагрим", category: "OTHER", removalPolicy: null, removalCreditByn: null, isOptional: true,
  addon: { priceDeltaByn, durationMinutes: null, maxQuantity: 1 },
});
// «Бесплатно» is an explicit toggle; a typed zero is an error.
const free = editor([addon("0.00")]);
assert.ok(free.includes("Бесплатно"));
assert.match(free, /<input type="checkbox" checked=""/);
assert.ok(!free.includes("Цена за единицу"));
assert.ok(editor([addon("0")]).includes(MONEY_FORMAT_ERROR));
assert.ok(!editor([addon(null)]).includes(MONEY_FORMAT_ERROR));
assert.ok(!editor([addon("15,50")]).includes(MONEY_FORMAT_ERROR));

console.log("partyMoneyFields: ok");
