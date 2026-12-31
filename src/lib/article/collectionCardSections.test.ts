import assert from "node:assert/strict";
import test from "node:test";
import type { OfferPageData } from "@/lib/offer/offerPageTypes";
import { buildCollectionOfferSections } from "./collectionCardSections";
import { collectionOfferTypeLabel } from "./collectionOfferTypeLabel";

const base = { schedule: undefined, pricing: {}, metaGrid: [], cta: { primaryLabel: "Записаться" } } as unknown as OfferPageData;
const titles = (p: OfferPageData) => buildCollectionOfferSections(p).map((s) => s.title);

test("classes show schedule and booking instructions", () => {
  const p = { ...base, schedule: { type: "classes", items: [{ id: "a", groupName: "Младшая", days: "Пн", time: "11:00" }] }, cta: { ...base.cta, instructions: "Запись обязательна" } } as OfferPageData;
  assert.deepEqual(titles(p), ["Расписание", "Важно"]);
  assert.match(buildCollectionOfferSections(p)[0].lines[0], /11:00/);
});
test("package parts respect optional flag and are not repeated next to package composition", () => {
  const parts = [{ title: "Аниматор", isOptional: false }, { title: "Торт", isOptional: true }];
  assert.deepEqual(buildCollectionOfferSections(base, parts)[0].lines, ["Аниматор", "Торт (дополнительно)"]);
  const packaged = { ...base, packageComposition: { included: [{ id: "1", title: "Аниматор", ruleLabel: "" }], addons: [] } } as OfferPageData;
  assert.deepEqual(buildCollectionOfferSections(packaged, parts), []);
});
test("camp shows shifts and accommodation from published page data", () => {
  const p = { ...base, schedule: { type: "shifts", items: [{ id: "s", dateFrom: "12 июня", price: "500 BYN" }] }, accommodation: { type: "Коттеджи", mealInfo: "Трёхразовое питание" } } as OfferPageData;
  assert.deepEqual(titles(p), ["Смены", "Проживание и питание"]);
});
test("empty fields don't create invented sections", () => {
  assert.deepEqual(titles(base), []);
  assert.deepEqual(titles({ ...base, openingHours: { lines: ["Пн–Пт 10–18"], closedDates: [] } }), ["Режим работы"]);
});
test("nothing is cut off and markup becomes plain text", () => {
  const faqItems = Array.from({ length: 12 }, (_, i) => ({ question: `Вопрос ${i}`, answer: "<b>Да</b>" }));
  const p = { ...base, description: "<p>Первый</p><p>Второй</p>", faqItems } as unknown as OfferPageData;
  const sections = buildCollectionOfferSections(p);
  assert.deepEqual(sections[0].lines, ["Первый", "Второй"]);
  assert.equal(sections[1].lines.length, 12);
  assert.ok(!sections.flatMap((s) => s.lines).join(" ").includes("<"));
});

test("texts the business wrote about a party are all shown", () => {
  const p = { ...base, partyTexts: { program: "Игры\nТорт", note: "Сменная обувь", prepaymentTerms: "30%", cancellationTerms: "За 3 дня" } } as OfferPageData;
  assert.deepEqual(titles(p), ["Программа и особенности", "Важно", "Предоплата", "Отмена и перенос"]);
});

test("offer badge respects canonical product type, not coarse legacy category", () => {
  assert.equal(collectionOfferTypeLabel("PARTY_PACKAGE", "SINGLE"), "Праздник под ключ");
  assert.equal(collectionOfferTypeLabel("ONE_TIME_ACTIVITY", "SINGLE"), "Занятие");
  assert.equal(collectionOfferTypeLabel("PLACE_VISIT", "SINGLE"), "Посещение места");
});
