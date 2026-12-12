import assert from "node:assert/strict";
import test from "node:test";
import { extractContentReferences, findStaleReferences, type ReferenceLookup } from "./staleReferences";

const none = { rows: [], liveIds: new Set<string>() };

test("collects catalogue cards and own links once, ignores other sites", () => {
  const refs = extractContentReferences({ blocks: [
    { type: "activityCard", entityType: "EVENT", entityId: "e1" },
    { type: "activityCard", entityType: "EVENT", entityId: "e1" },
    { type: "activityCard", entityType: "ROUTE", entityId: "r1" },
    { type: "paragraph", text: '<a href="/minsk/events/elka">a</a> <a href="https://mamago.by/minsk/places/park?x=1">b</a>' },
    { type: "paragraph", text: '<a href="https://other.by/minsk/events/foreign">c</a> <a href="/minsk/events">d</a>' },
    { type: "cta", url: "https://www.mamago.by/minsk/offers/skidka" },
  ] });
  assert.deepEqual(refs, [
    { kind: "EVENT", by: "id", value: "e1" },
    { kind: "EVENT", by: "slug", value: "elka" },
    { kind: "PLACE", by: "slug", value: "park" },
    { kind: "OFFER", by: "slug", value: "skidka" },
  ]);
  assert.deepEqual(extractContentReferences(null), []);
});

test("only references without a live target are stale", () => {
  const lookup: ReferenceLookup = {
    EVENT: { rows: [
      { id: "e1", slug: "past", title: "Прошедшая ёлка" },
      { id: "e2", slug: "same", title: "Архив" },
      { id: "e3", slug: "same", title: "Актуальное" },
    ], liveIds: new Set(["e3"]) },
    PLACE: none, OFFER: none, ARTICLE: none,
  };
  assert.deepEqual(findStaleReferences([{ kind: "EVENT", by: "id", value: "e1" }, { kind: "EVENT", by: "slug", value: "past" }], lookup), ["Прошедшая ёлка"]);
  assert.deepEqual(findStaleReferences([{ kind: "EVENT", by: "slug", value: "same" }], lookup), []);
  // A landing such as /minsk/events/weekend is not an event slug.
  assert.deepEqual(findStaleReferences([{ kind: "EVENT", by: "slug", value: "weekend" }], lookup), []);
  assert.deepEqual(findStaleReferences([{ kind: "PLACE", by: "id", value: "gone" }], lookup), ["Удалённая карточка"]);
});
