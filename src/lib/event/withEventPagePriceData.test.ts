/**
 * Regression tests for the Event public «Сколько это стоит» block.
 * Run: npx tsx src/lib/event/withEventPagePriceData.test.ts
 */
import assert from "node:assert/strict";
import type { EventPageData } from "./eventPageTypes";
import { withEventPagePriceData } from "./withEventPagePriceData";

const base = {} as EventPageData;

function testObjectPriceDataBecomesTableAndFinePrint() {
  const result = withEventPagePriceData(base, {
    items: [
      { id: "child", label: "Детский билет", price: "30", unit: "", description: "3–11 лет" },
      { id: "adult", label: "Взрослый билет", price: "50 BYN", unit: "" },
    ],
    note: "Детям до 3 лет бесплатно",
  });

  const html = result.priceNotesHtml ?? "";
  assert.match(html, /<table><tbody><tr><td><p>Детский билет<\/p><p class="mg-fine-print">3–11 лет<\/p><\/td><td><p>30&nbsp;<svg/);
  assert.match(html, /Взрослый билет/);
  assert.match(html, /<p class="mg-fine-print">Детям до 3 лет бесплатно<\/p>/);
  assert.equal("priceItems" in result, false);
}

function testLegacyArrayPriceData() {
  const result = withEventPagePriceData(base, [
    { id: "family", label: "Семейный билет", price: "80 BYN", unit: "" },
  ]);
  assert.match(result.priceNotesHtml ?? "", /Семейный билет/);
}

function testDetailsComeFirstAndAreSanitized() {
  const result = withEventPagePriceData(
    { priceDetails: '<p style="color:red" onclick="x()">Будни</p><script>alert(1)</script>' } as EventPageData,
    { items: [{ id: "a", label: "Взрослый", price: "40", unit: "" }], note: "" },
  );
  const html = result.priceNotesHtml ?? "";
  assert.ok(html.startsWith("<p>Будни</p><table>"), html);
  assert.ok(!html.includes("script") && !html.includes("style=\"color") && !html.includes("onclick"));
}

function testInvalidAndEmptyPriceDataIsSafe() {
  assert.equal(withEventPagePriceData(base, { items: "broken", note: 123 }).priceNotesHtml, undefined);
  assert.equal(withEventPagePriceData({ priceDetails: "<p></p>" } as EventPageData, null).priceNotesHtml, undefined);
}

function main() {
  testObjectPriceDataBecomesTableAndFinePrint();
  testLegacyArrayPriceData();
  testDetailsComeFirstAndAreSanitized();
  testInvalidAndEmptyPriceDataIsSafe();
  console.log("withEventPagePriceData tests: OK");
}

main();
