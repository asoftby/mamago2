/**
 * Единое поле «Подробнее о стоимости»: allowlist, совместимость со старыми
 * priceItems, валюта. Run: npx tsx src/lib/richtext/priceNotesHtml.test.ts
 */
import assert from "node:assert/strict";
import {
  buildPublicPriceNotesHtml,
  foldLegacyPriceItemsOnClear,
  minLegacyPrice,
  priceNotesHtmlForEditor,
  sanitizePriceNotesHtml,
  sanitizeScheduleJsonPriceDetails,
} from "./priceNotesHtml";

function testAllowlistKeepsStructureOnly() {
  const dirty =
    '<h1 style="font-size:40px">Тарифы</h1>' +
    '<p class="mg-fine-print evil">*Скидки не суммируются</p>' +
    '<div class="mg-info-block"><p><span style="color:red">Важно</span></p></div>' +
    '<table style="width:900px"><colgroup><col style="width:10px"></colgroup><tbody>' +
    '<tr><td colwidth="100" colspan="2" style="background:red"><p>Взрослый</p></td></tr></tbody></table>' +
    '<a href="javascript:alert(1)">x</a><a href="https://t.me/x" target="_blank">бот</a>' +
    '<img src=x onerror=alert(1)><font color="red">текст</font>';
  const clean = sanitizePriceNotesHtml(dirty);
  assert.ok(clean.includes("<h3>Тарифы</h3>"), clean);
  assert.ok(clean.includes('<p class="mg-fine-print">*Скидки не суммируются</p>'), clean);
  assert.ok(clean.includes('<div class="mg-info-block"><p>Важно</p></div>'), clean);
  assert.ok(clean.includes('<table><tbody><tr><td colspan="2"><p>Взрослый</p></td></tr></tbody></table>'), clean);
  assert.ok(clean.includes('<a href="https://t.me/x" target="_blank" rel="noopener noreferrer">бот</a>'), clean);
  assert.ok(!/style=|javascript:|<img|onerror|<font|evil|colgroup/.test(clean), clean);
  assert.ok(clean.includes("текст"));
}

function testPlainTextIsEscaped() {
  assert.equal(sanitizePriceNotesHtml("a < b\nc"), "<p>a &lt; b<br>c</p>");
}

function testEditorValueDoesNotBreakBrTags() {
  // normalizeRichTextCurrency превращал <br> в <BYN>; здесь валюта меняется только в тексте.
  const html = priceNotesHtmlForEditor("<p>Взрослый 40 Br<br>Тур. поездка 10 руб.</p>", null);
  assert.equal(html, "<p>Взрослый 40 BYN<br>Тур. поездка 10 BYN</p>");
}

function testEditorMergesLegacyRows() {
  const html = priceNotesHtmlForEditor("", {
    items: [{ id: "1", label: "Зип-лайн", price: "15", unit: "", description: "Рост от 130 см" }],
    note: "Скидки:\n- Студентам **-10%**\n- Многодетным *по удостоверению*",
  });
  assert.equal(
    html,
    '<table><tbody><tr><td><p>Зип-лайн</p><p class="mg-fine-print">Рост от 130 см</p></td><td><p>15 BYN</p></td></tr></tbody></table>' +
      '<p class="mg-fine-print">Скидки:</p>' +
      "<ul><li><p>Студентам <strong>-10%</strong></p></li><li><p>Многодетным <em>по удостоверению</em></p></li></ul>",
  );
}

function testPublicCurrencyIconOnlyInText() {
  const html = buildPublicPriceNotesHtml('<p>40 BYN, <a href="https://x.by/BYN">BYN</a></p>', null);
  assert.ok(html.startsWith("<p>40&nbsp;<svg"), html);
  assert.ok(html.includes('href="https://x.by/BYN"'), html);
  assert.equal(buildPublicPriceNotesHtml("", { items: [], note: "" }), "");
}

function testPublicDropsEmptyTableRows() {
  const editorHtml =
    '<table><tbody><tr><td colspan="1" rowspan="1"><p>Взрослый</p></td><td colspan="1" rowspan="1"><p>45</p></td></tr>' +
    '<tr><td colspan="1" rowspan="1"><p></p></td><td colspan="1" rowspan="1"><p></p></td></tr></tbody></table>' +
    '<table><tbody><tr><td><p></p></td></tr></tbody></table>';
  const html = buildPublicPriceNotesHtml(editorHtml, null);
  assert.equal(html.match(/<tr>/g)?.length, 1, html);
  assert.equal(html.match(/<table>/g)?.length, 1, html);
}

function testMinLegacyPrice() {
  assert.equal(
    minLegacyPrice({ items: [
      { id: "a", label: "A", price: "45", unit: "" },
      { id: "b", label: "B", price: "30,5", unit: "" },
      { id: "c", label: "C", price: "Бесплатно", unit: "" },
    ], note: "" }),
    30.5,
  );
  assert.equal(minLegacyPrice(null), null);
}

function testScheduleJsonSanitizer() {
  const input = { pricingMode: "from", priceDetails: "<p onclick=x>Hi</p><script>1</script>" };
  assert.deepEqual(sanitizeScheduleJsonPriceDetails(input), { pricingMode: "from", priceDetails: "<p>Hi</p>" });
  assert.deepEqual(sanitizeScheduleJsonPriceDetails({ priceDetails: "<p> </p>" }), { priceDetails: "" });
  const untouched = { pricingMode: "free" };
  assert.equal(sanitizeScheduleJsonPriceDetails(untouched), untouched);
}

function testFoldLegacyOnPartialSave() {
  const legacy = { items: [{ id: "a", label: "Взрослый", price: "40", unit: "" }], note: "Скидки не суммируются" };
  const cleared = { items: [], note: "" };
  const base = { pricingMode: "from", priceDetails: "<p>Будни</p>" };
  // Автосохранение без scheduleJson (меняли только название): строки переезжают в HTML.
  const folded = foldLegacyPriceItemsOnClear({
    scheduleJsonProvided: false, incomingPriceItems: cleared, existingPriceItems: legacy, nextScheduleJson: base,
  });
  assert.equal(
    folded.priceDetails,
    '<p>Будни</p><table><tbody><tr><td><p>Взрослый</p></td><td><p>40 BYN</p></td></tr></tbody></table>' +
      '<p class="mg-fine-print">Скидки не суммируются</p>',
  );
  assert.equal(folded.pricingMode, "from");
  // Форма прислала уже перенесённый HTML: повторно не дублируем.
  assert.equal(foldLegacyPriceItemsOnClear({
    scheduleJsonProvided: true, incomingPriceItems: cleared, existingPriceItems: legacy, nextScheduleJson: base,
  }), base);
  // priceItems не трогают или старых строк нет: без изменений.
  assert.equal(foldLegacyPriceItemsOnClear({
    scheduleJsonProvided: false, incomingPriceItems: undefined, existingPriceItems: legacy, nextScheduleJson: base,
  }), base);
  assert.equal(foldLegacyPriceItemsOnClear({
    scheduleJsonProvided: false, incomingPriceItems: cleared, existingPriceItems: cleared, nextScheduleJson: base,
  }), base);
}

testAllowlistKeepsStructureOnly();
testPlainTextIsEscaped();
testEditorValueDoesNotBreakBrTags();
testEditorMergesLegacyRows();
testPublicCurrencyIconOnlyInText();
testPublicDropsEmptyTableRows();
testMinLegacyPrice();
testScheduleJsonSanitizer();
testFoldLegacyOnPartialSave();
console.log("priceNotesHtml tests: OK");
