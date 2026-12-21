import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { getDefaultFormData } from "./defaults";
import type { OfferFormData, PartyCategory } from "./types";
import { getPartyFieldRules, isSelectablePartyCategory } from "@/lib/offers/partyCategoryFields";

// eslint-disable-next-line @typescript-eslint/no-require-imports
require.extensions[".css"] = () => {};
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { Step2Placements } = require("./steps/Step2Placements") as typeof import("./steps/Step2Placements");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { isStepComplete, getMissingFieldsForStep } = require("./offerWizardSteps.config") as typeof import("./offerWizardSteps.config");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { buildOfferUpdatePayload } = require("./mappers") as typeof import("./mappers");

// Matrix from spec 9.1 / task 3.
const expect: Record<PartyCategory, [boolean, boolean, boolean, boolean]> = {
  // location, duration, children, mount
  VENUE: [true, true, true, false],
  ANIMATOR: [true, true, true, false],
  SHOW: [true, true, true, false],
  MASTER_CLASS: [true, true, true, false],
  CAKE: [true, false, false, false],
  FOOD: [true, false, true, false],
  DECOR: [false, false, false, true],
  PHOTO: [true, true, false, false],
  PROGRAM: [true, true, true, false],
  OTHER: [true, true, true, false],
};
for (const [category, [loc, dur, kids, mount]] of Object.entries(expect)) {
  const rules = getPartyFieldRules("PARTY_SERVICE", category);
  assert.deepEqual([rules.askLocation, rules.askDuration, rules.askChildren, rules.askMountMinutes], [loc, dur, kids, mount], category);
}
assert.deepEqual(getPartyFieldRules("PARTY_PACKAGE", null), { askLocation: true, askDuration: true, askChildren: true, askMountMinutes: false });
assert.equal(isSelectablePartyCategory("PROGRAM", null), false);
assert.equal(isSelectablePartyCategory("OTHER", "OTHER"), true, "legacy category stays on an old offer");
assert.equal(isSelectablePartyCategory("CAKE", null), true);

function offer(patch: Partial<OfferFormData>): OfferFormData {
  const base = getDefaultFormData("place-id");
  return { ...base, productType: "PARTY_SERVICE", offerWizardType: "SINGLE", requestedPlacements: ["BIRTHDAY"],
    ...patch, birthdayDetails: { ...base.birthdayDetails, included: "Шары", ...(patch.birthdayDetails ?? {}) } };
}
const render = (data: OfferFormData) => renderToStaticMarkup(createElement(Step2Placements, {
  data, onChange: () => undefined, isEditable: true, v2: true,
}));

// Decor: no «Где проходит», no duration or children, optional mount time; step complete without location.
const decor = offer({ partyCategory: "DECOR" });
const decorHtml = render(decor);
assert.ok(!decorHtml.includes("Где проходит"));
assert.ok(!decorHtml.includes("Продолжительность"));
assert.ok(decorHtml.includes("Время на монтаж"));
assert.equal(isStepComplete("placements", decor, "v2"), true);
assert.deepEqual(getMissingFieldsForStep("placements", decor, "v2"), []);
// Mount time is saved for decor only.
assert.equal((buildOfferUpdatePayload({ ...decor, birthdayDetails: { ...decor.birthdayDetails, mountMinutes: 90 } }) as { details?: { mountMinutes?: number } }).details?.mountMinutes, 90);
const cakeWithMount = offer({ partyCategory: "CAKE", birthdayDetails: { ...decor.birthdayDetails, mountMinutes: 90 } });
assert.equal((buildOfferUpdatePayload(cakeWithMount) as { details?: { mountMinutes?: number } }).details?.mountMinutes, undefined);

// Food keeps the children question; cake does not; both ask how the order is received.
function cake0() { return offer({ partyCategory: "CAKE" }); }
const food = render(offer({ partyCategory: "FOOD" }));
assert.ok(food.includes("Как получить заказ"));
assert.ok(food.includes("Количество детей"));
assert.ok(!render(cake0()).includes("Количество детей"));
const cake = offer({ partyCategory: "CAKE" });
assert.ok(!render(cake).includes("Продолжительность"));
assert.deepEqual(getMissingFieldsForStep("placements", cake, "v2"), ["Как получить заказ"]);

// Animator: location still required.
const animator = offer({ partyCategory: "ANIMATOR" });
assert.equal(isStepComplete("placements", animator, "v2"), false);
assert.deepEqual(getMissingFieldsForStep("placements", animator, "v2"), ["Где проходит"]);

// Prototype fields are shown for the category and saved sanitised.
const animatorHtml = render(animator);
for (const text of ["Подробнее об услуге", "Персонажи и костюмы", "Сколько аниматоров", "Что нужно от площадки", "Выезд и доставка за город"]) {
  assert.ok(animatorHtml.includes(text), text);
}
assert.ok(render(cake).includes("Начинки") && render(cake).includes("Минимальный вес заказа"));
assert.ok(render(offer({ partyCategory: "FOOD" })).includes("Аллергены"));
assert.ok(!render(offer({ partyCategory: "OTHER" })).includes("Подробнее об услуге"));
const withFields = offer({ partyCategory: "ANIMATOR", birthdayDetails: { ...animator.birthdayDetails, categoryFields: { chars: ["Эльза", "Чужой"], team: "2", junk: "x" } } });
const saved = (buildOfferUpdatePayload(withFields) as { details?: { categoryFields?: Record<string, unknown> } }).details?.categoryFields;
assert.deepEqual(saved, { chars: ["Эльза"], team: "2" });
const venue = (buildOfferUpdatePayload(offer({ partyCategory: "DECOR", birthdayDetails: { ...animator.birthdayDetails, categoryFields: { chars: ["Эльза"] } } })) as { details?: { categoryFields?: unknown } }).details?.categoryFields;
assert.equal(venue, undefined, "fields of another category are not saved");

// A saved location restriction on decor stays editable (it still drives selection).
const decorSaved = offer({ partyCategory: "DECOR", birthdayDetails: { ...decor.birthdayDetails, locationType: "ON_SITE" } });
assert.ok(render(decorSaved).includes("Где проходит"), "saved restriction remains visible");
// Number fields keep the typed text; the first digit is not forced up to the minimum.
const photoHtml = render(offer({ partyCategory: "PHOTO", birthdayDetails: { ...decor.birthdayDetails, categoryFields: { photos: 50 } } }));
assert.ok(photoHtml.includes('value="50"'));
assert.ok(photoHtml.includes('placeholder="10–300"'));

console.log("partyCategoryFields: ok");
