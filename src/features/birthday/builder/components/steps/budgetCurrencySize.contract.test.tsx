import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BelarusianRubleIcon } from "@/components/icons/BelarusianRubleIcon";

// Both budget selectors use the same BYN glyph, visually matched to the amount.
for (const file of ["StepFormat.tsx", "StepBudget.tsx"]) {
  const source = readFileSync(`src/features/birthday/builder/components/steps/${file}`, "utf8");
  assert.equal(
    source.match(/<BelarusianRubleIcon size="text" \/>/g)?.length,
    4,
    `${file}: all four budget labels must use the proportional currency icon`,
  );
  assert.doesNotMatch(source, /<BelarusianRubleIcon\s*\/>/);
}

// The budget is never compulsory: «Неважно» is a real choice.
assert.match(readFileSync("src/features/birthday/builder/components/steps/StepFormat.tsx", "utf8"), /key: "unknown", title: "Неважно"/);

const icon = renderToStaticMarkup(createElement(BelarusianRubleIcon, { size: "text" }));
assert.match(icon, /height:0\.75em/);
assert.match(icon, /vertical-align:middle/);
assert.match(icon, /stroke-width="28"/);
assert.match(icon, /translateY\(0\.025em\)/);

console.log("budgetCurrencySize.contract.test.tsx: OK");
