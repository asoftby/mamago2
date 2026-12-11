/**
 * Regression contract for shared entity wizards on narrow viewports.
 *
 * The event wizard exposed three coupled mobile regressions:
 * - nested page/card padding made the actual form too narrow;
 * - Back and Continue lived in different vertical rows;
 * - 8–10 step labels were compressed into the progress strip.
 *
 * Keep these assertions source-level so the shared shell cannot silently
 * regress without a browser harness.
 *
 * Run: pnpm test:responsive-wizard
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

function read(path: string): string {
  return readFileSync(path, "utf8");
}

const header = read("src/components/form-shell/FormWizardHeader.tsx");
const content = read("src/components/form-shell/FormPrimaryContentCard.tsx");
const actions = read("src/components/form-shell/FormStickyActionBar.tsx");
const progress = read("src/components/ui/wizard-progress.tsx");
const eventWizard = read("src/components/business/wizard/event/EventWizard.tsx");
const eventMobileEntry = read("src/components/business/wizard/event/MobileEventWizardProgress.tsx");
const placeWizard = read("src/components/business/wizard/place/PlaceWizard.tsx");
const offerWizard = read("src/components/business/wizard/offer/OfferWizard.tsx");
const sharedMobileProgress = read("src/components/ui/mobile-wizard-progress.tsx");

assert.match(
  header,
  /max-w-5xl/,
  "Wizard shell should use the wider max-w-5xl editing surface",
);
assert.match(
  header,
  /px-4 py-3 sm:px-6 sm:py-4 lg:px-8/,
  "Mobile header should keep a compact 16px viewport inset",
);
assert.doesNotMatch(
  header,
  /hidden shrink-0 text-right text-xs text-muted-foreground sm:block/,
  "Mobile header must not hide trailing save/error status",
);
assert.match(
  header,
  /shrink-0 text-left text-xs text-muted-foreground sm:pt-1 sm:text-right/,
  "Trailing save/error status must remain visible and readable on mobile",
);
assert.match(
  content,
  /pb-40 pt-3 sm:px-6 sm:pb-32 sm:pt-6 lg:px-8/,
  "Mobile form container must not add horizontal page padding on top of card padding",
);
assert.match(
  content,
  /bg-card px-4 py-5 sm:rounded-xl sm:border sm:p-6 sm:shadow-sm lg:p-8/,
  "Mobile form should be an edge-to-edge surface with only a 16px readable inset",
);

assert.match(
  actions,
  /pb-\[max\(0\.75rem,env\(safe-area-inset-bottom\)\)\]/,
  "Sticky mobile actions must respect iOS safe-area",
);
assert.match(
  actions,
  /className="sm:hidden"/,
  "Sticky action bar must have a dedicated mobile layout",
);
assert.match(
  actions,
  /flex min-h-11 items-stretch gap-2/,
  "Mobile wizard actions must share one aligned 44px row",
);
assert.match(
  actions,
  /h-11 min-w-0 flex-1 touch-manipulation/,
  "The mobile primary action must consume the remaining row width",
);

assert.match(
  progress,
  /hidden items-center gap-1 whitespace-nowrap text-xs font-medium[^"]*sm:flex/,
  "Step labels must be hidden on narrow mobile and restored from sm upward",
);
assert.match(
  progress,
  /h-6 w-6[^"]*sm:h-5 sm:w-5/,
  "Mobile progress should use readable numbered step dots",
);
assert.match(
  progress,
  /aria-label=\{\`Шаг \$\{step\.id\}: \$\{step\.label\}\`\}/,
  "Hidden mobile labels must remain available to assistive technology",
);

assert.match(
  eventWizard,
  /<FormWizardHeader/,
  "Event wizard must stay on the shared responsive header contract",
);
assert.match(
  eventWizard,
  /<FormPrimaryContentCard>/,
  "Event wizard must stay on the shared responsive content contract",
);
assert.match(
  eventWizard,
  /<FormStickyActionBar/,
  "Event wizard must stay on the shared responsive action contract",
);
assert.match(
  eventWizard,
  /<MobileEventWizardProgress/,
  "Event wizard must stay on the shared stepper (mobile and desktop)",
);
assert.doesNotMatch(
  eventWizard,
  /<WizardProgress/,
  "Event wizard must not render a separate desktop stepper",
);

assert.match(
  eventMobileEntry,
  /MobileWizardProgress as MobileEventWizardProgress/,
  "Events must use the canonical shared mobile stepper",
);
for (const [name, wizard] of [
  ["Place", placeWizard],
  ["Offer", offerWizard],
] as const) {
  assert.match(wizard, /<MobileWizardProgress/, name + " must use the same stepper as Events");
  assert.doesNotMatch(wizard, /<WizardProgress/, name + " must not render a separate desktop stepper");
}
assert.match(sharedMobileProgress, /const VISIBLE_STEPS = 5/, "Show 5 steps on mobile");
assert.match(sharedMobileProgress, /touch-pan-x gap-2 overflow-x-auto/, "Mobile steps must support horizontal swiping");
assert.match(sharedMobileProgress, /Показать предыдущие шаги/, "Mobile progress must expose previous steps");
assert.match(sharedMobileProgress, /scroller\.scrollTo\(/, "Active step must scroll into view");

// Event-only mobile navigation preserves focus until click (not pointerdown),
// and does not change validation or activate a second step on a double tap.
assert.match(actions, /onPointerDown=\{handleMobileContinuePointerDown\}/);
assert.match(actions, /onClick=\{handleMobileContinueClick\}/);
assert.match(actions, /event\.pointerType === "touch" && focusedEditor\(\)/);
assert.match(actions, /onContinue\?\.\(\);\s*active\?\.blur\(\)/);
assert.match(eventWizard, /preserveContinueFocus/);
assert.match(eventWizard, /now - lastContinueAtRef\.current < 350/);
assert.match(eventWizard, /setCurrentStep\(Math\.min\(currentStep \+ 1, TOTAL_STEPS\)\)/);

// The event wizard must not expose an enabled Continue control before hydration.
assert.match(eventWizard, /const hydrated = useHydrated\(\)/);
assert.match(eventWizard, /const phase = hydrated \? formWizardPhaseFromFlags\(\{ isSaving, isSubmitting \}\) : "loading"/);
assert.match(eventWizard, /const readyActionLabels = hydrated \? actionLabels : \{ \.\.\.actionLabels, next: "Загрузка…" \}/);
assert.match(eventWizard, /<FormStickyActionBar\s+phase=\{phase\}\s+labels=\{readyActionLabels\}/);
assert.match(actions, /phase === "loading"/);
assert.match(actions, /onClick=\{handleMobileContinueClick\}\s+disabled=\{busy \|\| continueDisabled\}/);

console.log("formWizardMobileContract.test.ts: OK");
