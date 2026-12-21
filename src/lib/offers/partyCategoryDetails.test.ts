import assert from "node:assert/strict";
import {
  formatPartyCategoryFields,
  getPartyCategoryFieldDefs,
  sanitizePartyCategoryFields,
} from "./partyCategoryDetails";

// Every selectable category exposes its prototype fields; OTHER has none.
const categories = ["VENUE", "ANIMATOR", "SHOW", "MASTER_CLASS", "CAKE", "FOOD", "DECOR", "PHOTO", "PROGRAM"];
for (const category of categories) assert.ok(getPartyCategoryFieldDefs(category).length > 0, category);
assert.equal(getPartyCategoryFieldDefs("OTHER").length, 0);
assert.equal(getPartyCategoryFieldDefs(null).length, 0);
const keys = (category: string, values = {}) => getPartyCategoryFieldDefs(category, values).map((f) => f.key);
assert.ok(keys("ANIMATOR").includes("chars") && keys("ANIMATOR").includes("team") && keys("ANIMATOR").includes("travel"));
assert.ok(keys("CAKE").includes("fill") && keys("CAKE").includes("weightMin") && !keys("CAKE").includes("qtyMin"));
assert.ok(keys("CAKE", { cunit: "За штуку" }).includes("qtyMin") && !keys("CAKE", { cunit: "За штуку" }).includes("weightMin"));
assert.ok(keys("FOOD").includes("allergy") && keys("PHOTO").includes("photos") && keys("VENUE").includes("allow"));
assert.ok(!keys("VENUE").includes("travel"), "a venue does not travel");

// Sanitising: unknown keys, wrong types, out-of-range numbers and foreign options are dropped.
const clean = sanitizePartyCategoryFields("ANIMATOR", {
  chars: ["Эльза", "Не из списка", "Эльза"], charsOwn: "  Свой   герой ", team: "2", need: "не массив",
  km: 99, travel: "По запросу", evil: "<script>", __proto__: { x: 1 },
});
assert.deepEqual(clean, { chars: ["Эльза"], charsOwn: "Свой герой", team: "2", travel: "По запросу" });
assert.deepEqual(sanitizePartyCategoryFields("DECOR", { chars: ["Эльза"] }), {}, "fields of another category are dropped");
assert.deepEqual(sanitizePartyCategoryFields("CAKE", "text"), {});
assert.deepEqual(sanitizePartyCategoryFields("CAKE", { cunit: "За штуку", qtyMin: 2, weightMin: 1 }), { cunit: "За штуку", qtyMin: 2 });
assert.equal(sanitizePartyCategoryFields("CAKE", { leadDays: 30 }).leadDays, undefined, "above the maximum");
assert.equal(sanitizePartyCategoryFields("PHOTO", { photos: 54 }).photos, 50, "rounded to the step");
assert.equal(sanitizePartyCategoryFields("SHOW", { showType: "Научное", showTypeOwn: "ignored" }).showTypeOwn, undefined, "own text only with the «Другое» option");
assert.equal(sanitizePartyCategoryFields("SHOW", { showType: "Другое", showTypeOwn: "Шоу пузырей" }).showTypeOwn, "Шоу пузырей");
assert.equal(String(sanitizePartyCategoryFields("ANIMATOR", { charsOwn: "x".repeat(500) }).charsOwn).length, 200);

// Public rows: readable labels, own text appended, booleans as Да/Нет.
const rows = formatPartyCategoryFields("MASTER_CLASS", { result: ["Магнит"], resultOwn: "Брелок", mat: true });
assert.deepEqual(rows, [
  { label: "Что ребёнок унесёт с собой", value: "Магнит, Брелок" },
  { label: "Материалы входят в цену", value: "Да" },
]);
assert.deepEqual(formatPartyCategoryFields("PHOTO", { photos: 50, dueDays: 7 }), [
  { label: "Сколько фото отдаём", value: "от 50 фото" },
  { label: "Срок сдачи", value: "7 дн." },
]);
assert.deepEqual(formatPartyCategoryFields("ANIMATOR", undefined), []);
assert.deepEqual(formatPartyCategoryFields("CAKE", { weightMin: 0.5 }), [{ label: "Минимальный вес заказа", value: "0,5 кг" }]);
console.log("partyCategoryDetails: ok");
