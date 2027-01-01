import assert from "node:assert/strict";
import test from "node:test";
import { classPriceCaption } from "./classDisplay";

test("подпись берётся из тарифа с той же суммой, иначе пусто", () => {
  const tariffs = [
    { label: "Пробное", price: "0" },
    { label: "Разовое занятие", price: "30" },
    { label: "Абонемент: 8 занятий", price: "200" },
  ];
  assert.equal(classPriceCaption(tariffs, "30"), "Разовое занятие");
  assert.equal(classPriceCaption(tariffs, "200"), "Абонемент: 8 занятий");
  assert.equal(classPriceCaption(tariffs, "45"), "");
  assert.equal(classPriceCaption(tariffs, ""), "");
});
