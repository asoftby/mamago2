/**
 * OfferWizard follows EventWizard for shared sticky-bar behaviour:
 * the reason «Далее» is blocked stays next to the button, a double tap
 * cannot skip a step, actions wait for hydration and banners share the
 * editor width. Source contract plus the shared formatter.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { formatWizardStepIssues } from "../shared/formatStepIssues";
import { formatEventStepNavigationIssues } from "../event/navigation";

assert.equal(formatWizardStepIssues([]), undefined);
assert.equal(formatWizardStepIssues(["Название", " Название ", ""]), "Название");
assert.equal(formatWizardStepIssues(["А", "Б", "В", "Г", "Д"]), "А · Б · В · ещё 2");
// Event keeps its previous output through the shared formatter.
assert.equal(formatEventStepNavigationIssues(["Название", "Формат"]), "Название · Формат");

const source = readFileSync(join(__dirname, "OfferWizard.tsx"), "utf8");
const handleNext = source.slice(source.indexOf("const handleNext"), source.indexOf("const handlePrev"));
assert.ok(!handleNext.includes("toast."), "incomplete step: no disappearing toast");
assert.ok(handleNext.includes("setNextAttemptedStepKey(currentStepKey)"), "incomplete step: hint is remembered");
assert.ok(/now - lastContinueAtRef\.current < 350/.test(handleNext), "double tap guard");
assert.ok(
  handleNext.indexOf("setNextAttemptedStepKey(currentStepKey)") < handleNext.indexOf("lastContinueAtRef.current < 350"),
  "a blocked tap shows the hint even right after a successful one",
);
assert.ok(source.includes("continueHint={continueHint}"), "hint reaches the sticky bar");
assert.ok(source.includes("busyHint={busyHint}"), "busy hint reaches the sticky bar");
assert.ok(source.includes("preserveContinueFocus"), "mobile keyboard keeps the Continue tap");
assert.ok(/hydrated \? formWizardPhaseFromFlags/.test(source), "no actionable Continue before hydration");
assert.ok(!source.includes("max-w-4xl"), "draft banner uses the shared editor width");
assert.equal(source.split("formShellContentWidthClass} px-4 pt-4").length - 1, 2, "both banners aligned with the editor");

console.log("offerWizardEventParity contract tests passed");
