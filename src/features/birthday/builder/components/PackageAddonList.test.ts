import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PackageAddonList } from "./PackageAddonList";
import { parsePackageAddons } from "../lib/packageAddons";

const addon = { id: "a", title: "Шары", category: "DECOR", priceDeltaByn: null, durationMinutes: null, maxQuantity: 2 };
function render(value: unknown, quantity = 0, disabled = false) {
  return renderToStaticMarkup(createElement(PackageAddonList, {
    addons: parsePackageAddons(value), disabled, onChange: () => assert.fail(),
    selections: quantity ? [{ addonId: addon.id, quantity }] : [],
  }));
}

test("legacy packages render no extra section even with stale selections", () => {
  assert.equal(render(undefined, 1), "");
  assert.equal(render([]), "");
});

test("quantity controls respect the limit, disabled state and single-item removal", () => {
  const initial = render([addon]);
  assert.match(initial, /Цена по запросу/);
  assert.match(initial, /Добавить: Шары/);
  const max = render([addon], 2);
  assert.match(max, /aria-live="polite">2</);
  const buttons = max.match(/<button[^>]*>/g) ?? [];
  assert.equal(buttons.length, 2);
  for (const button of buttons) assert.match(button, /type="button"/);
  assert.doesNotMatch(buttons[0], / disabled=/);
  assert.match(buttons[1], / disabled=/);
  assert.match(buttons[1], /Больше: Шары/);
  assert.equal(render([addon], 1, true).match(/<button[^>]* disabled=/g)?.length, 2);
  assert.match(render([{ ...addon, maxQuantity: 1 }], 1), /Убрать: Шары/);
});
