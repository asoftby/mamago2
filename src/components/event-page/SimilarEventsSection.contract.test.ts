import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const similar = readFileSync(new URL("./SimilarEventsSection.tsx", import.meta.url), "utf8");
const card = readFileSync(new URL("../events/EventCard.tsx", import.meta.url), "utf8");
const loader = readFileSync(new URL("../../lib/event/loadSimilarActivities.ts", import.meta.url), "utf8");
const types = readFileSync(new URL("../../lib/event/eventPageTypes.ts", import.meta.url), "utf8");
const conversion = readFileSync(new URL("./ConversionEventPageView.tsx", import.meta.url), "utf8");
const view = readFileSync(new URL("./EventPageView.tsx", import.meta.url), "utf8");

test("related events reuse the canonical home/discovery card and save action", () => {
  assert.match(similar, /import \{ EventCard \} from "@\/components\/events\/EventCard"/);
  assert.match(similar, /<EventCard/);
  assert.match(similar, /saveMeta=\{\{/);
  assert.match(similar, /source: "similar-events"/);
  assert.match(card, /<SaveHeart/);
  assert.doesNotMatch(similar, /<img|<Image|renderCurrencyText|normalizeUiCurrencyText/);
});

test("related events use the shared horizontal carousel shell (swipe + desktop arrows)", () => {
  assert.match(similar, /HorizontalCardRow/);
  assert.match(similar, /EVENT_CARD_SHELL/);
  assert.match(similar, /framing="fixed"/);
  assert.match(similar, /coverRatio="2\/3"/);
  assert.match(similar, /coverFit="contain"/);
});

test("related events share category, date, price and server CTA props", () => {
  assert.match(similar, /categoryLabel=\{ev\.categoryLabel\}/);
  assert.match(similar, /metaLabel=\{/);
  assert.match(similar, /priceLabel=\{ev\.priceLabel\}/);
  assert.match(similar, /cta=\{ev\.cta \?\? null\}/);
  assert.match(types, /cta\?:/);
});

test("cover CTA stays outside the card Link (no nested interactive links)", () => {
  assert.match(card, /<\/Link>[\s\S]*?<EventCardCtaButton[^>]*variant="cover"/);
  assert.match(card, /\{cta \? \(/);
});

test("server mapping resolves CTA via shared resolver + batched bookable ids (no N+1)", () => {
  assert.match(loader, /resolveEventCardCta/);
  assert.match(loader, /withEventCardPlanDate/);
  assert.match(loader, /loadBookableEventCardIds/);
  assert.doesNotMatch(loader, /for\s*\([^)]*of\s*(ids|selectedRanked)/);
});

test("alternate conversion view reuses SimilarEventsSection instead of a custom grid", () => {
  assert.match(conversion, /<SimilarEventsSection/);
  assert.doesNotMatch(conversion, /data\.similar\.map\(/);
});

test("event page shows the full persona-matching pool without a client re-cap to 4", () => {
  assert.match(view, /data\.similar\.filter/);
  assert.doesNotMatch(view, /candidates\.slice\(0,\s*4\)/);
  assert.doesNotMatch(view, /\.slice\(0,\s*4\)/);
});
