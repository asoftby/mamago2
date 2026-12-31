import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { CollectionFitBadgeProvider } from "./CollectionFitBadgeContext";
import { OfferDisclosure } from "./OfferDisclosure";

const card = (label: string | null) => renderToStaticMarkup(
  <CollectionFitBadgeProvider label={label}>
    <OfferDisclosure title="Тест: Мир настольных игр" meta="4–12 лет" open onToggle={() => {}}><div>Стоимость</div></OfferDisclosure>
  </CollectionFitBadgeProvider>,
);

test("fit label is shown once in the offer header", () => {
  const html = card("Подходит Степану");
  assert.match(html, /Тест: Мир настольных игр[\s\S]*4–12 лет[\s\S]*Подходит Степану[\s\S]*Стоимость/);
  assert.equal((html.match(/Подходит Степану/g) ?? []).length, 1);
});

test("no badge when suitability is not proven", () => {
  assert.doesNotMatch(card(null), /Подходит/);
});
