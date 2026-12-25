import assert from "node:assert/strict";
import { test } from "node:test";
import { partyBudgetWarning } from "./catalogSelection";
import { packageComponentRuleLabel, partyPriceView } from "./partyPriceView";

test("fixed prices only read as an exact price", () => {
  const view = partyPriceView({ minimumByn: 420, hasFromPrices: false, unknownCount: 0 });
  assert.equal(view.kind, "EXACT");
  assert.equal(view.amount, "420 BYN");
  assert.equal(view.hint, null);
});

test("a starting price makes the total preliminary", () => {
  const view = partyPriceView({ minimumByn: 420, hasFromPrices: true, unknownCount: 0 });
  assert.equal(view.kind, "ESTIMATE");
  assert.match(view.amount, /^От 420/);
});

test("anything the organiser must price makes it a quote, never a firm number", () => {
  const withKnown = partyPriceView({ minimumByn: 300, hasFromPrices: false, unknownCount: 1 });
  assert.equal(withKnown.kind, "QUOTE");
  assert.equal(withKnown.amount, "300 BYN + 1 услуга по запросу");
  assert.equal(partyPriceView({ minimumByn: 485, hasFromPrices: true, unknownCount: 3 }).amount,
    "От 485 BYN + 3 услуги по запросу");
  const none = partyPriceView({ minimumByn: 0, hasFromPrices: false, unknownCount: 2 });
  assert.equal(none.amount, "Стоимость уточняется");
});

test("every removal policy has a plain label; an unset rule means approval", () => {
  assert.equal(packageComponentRuleLabel("REQUIRED"), "Обязательный");
  assert.match(packageComponentRuleLabel("REMOVABLE_FIXED_CREDIT"), /скидкой/);
  assert.match(packageComponentRuleLabel("REMOVABLE_NO_REFUND"), /не меняется/);
  assert.equal(packageComponentRuleLabel("REMOVABLE_QUOTE_REQUIRED"), "Изменение по согласованию");
  assert.equal(packageComponentRuleLabel(null), "Изменение по согласованию");
});

test("zero never reads as a price: unknown stays unknown, all-free says free", () => {
  assert.equal(partyPriceView({ minimumByn: 0, hasFromPrices: true, unknownCount: 0 }).amount, "Стоимость уточняется");
  assert.equal(partyPriceView({ minimumByn: 0, hasFromPrices: false, unknownCount: 0 }).amount, "Бесплатно");
});

test("the budget warning does not call an exact total preliminary", () => {
  const exact = partyBudgetWarning({ minimumByn: 750, hasUnknownPrices: false }, 500, true);
  assert.match(exact!, /^Стоимость праздника — 750/);
  assert.doesNotMatch(exact!, /от 750|Предварительная/);
  assert.match(partyBudgetWarning({ minimumByn: 750, hasUnknownPrices: false }, 500)!, /от 750/);
});

test("a quote hint promises no confirmation step", () => {
  const view = partyPriceView({ minimumByn: 300, hasFromPrices: false, unknownCount: 1 });
  assert.doesNotMatch(view.hint!, /подтвердите|бронирован/);
});
