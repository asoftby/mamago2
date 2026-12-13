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
    { kind: "EVENT", by: "slug", value: "elka", citySlug: "minsk" },
    { kind: "PLACE", by: "slug", value: "park", citySlug: "minsk" },
    { kind: "OFFER", by: "slug", value: "skidka", citySlug: "minsk" },
  ]);
  assert.deepEqual(extractContentReferences(null), []);
});

test("only references without a live target in the linked city are stale", () => {
  const lookup: ReferenceLookup = {
    EVENT: { rows: [
      { id: "e1", slug: "past", title: "Прошедшая ёлка", cityId: "c-minsk" },
      { id: "e2", slug: "elka", title: "Минская ёлка", cityId: "c-minsk" },
      { id: "e3", slug: "elka", title: "Гродненская ёлка", cityId: "c-grodno" },
      { id: "e4", slug: "country", title: "По всей стране", cityId: null },
      { id: "e5", slug: "park", title: "Минский праздник", cityId: "c-minsk" },
      { id: "e6", slug: "park", title: "Праздник без города", cityId: null },
      { id: "e7", slug: "solo", title: "Только в Гродно", cityId: "c-grodno" },
    ], liveIds: new Set(["e3", "e4", "e6", "e7"]) },
    PLACE: none, OFFER: none, ARTICLE: none,
    cityIdBySlug: new Map([["minsk", "c-minsk"], ["grodno", "c-grodno"]]),
  };
  const slug = (value: string, citySlug = "minsk") => ({ kind: "EVENT" as const, by: "slug" as const, value, citySlug });
  assert.deepEqual(findStaleReferences([{ kind: "EVENT", by: "id", value: "e1" }, slug("past")], lookup), ["Прошедшая ёлка"]);
  // A live namesake in another city does not repair the Minsk link.
  assert.deepEqual(findStaleReferences([slug("elka")], lookup), ["Минская ёлка"]);
  assert.deepEqual(findStaleReferences([slug("elka", "grodno"), slug("country")], lookup), []);
  // A dead Minsk page is not repaired by a namesake without a city either.
  assert.deepEqual(findStaleReferences([slug("park")], lookup), ["Минский праздник"]);
  // With nothing in Minsk, the public route opens the only namesake.
  assert.deepEqual(findStaleReferences([slug("solo")], lookup), []);
  // A landing such as /minsk/events/weekend is not an event slug.
  assert.deepEqual(findStaleReferences([slug("weekend")], lookup), []);
  assert.deepEqual(findStaleReferences([{ kind: "PLACE", by: "id", value: "gone" }], lookup), ["Удалённая карточка"]);
});

test("country and region articles are linked without a city", () => {
  const refs = extractContentReferences({ blocks: [
    { type: "paragraph", text: '<a href="/blog/kupale">a</a> <a href="https://mamago.by/blog/leto">b</a> <a href="/events/x">c</a> <a href="https://other.by/blog/foreign">d</a>' },
  ] });
  assert.deepEqual(refs, [
    { kind: "ARTICLE", by: "slug", value: "kupale", citySlug: "" },
    { kind: "ARTICLE", by: "slug", value: "leto", citySlug: "" },
  ]);
  const lookup: ReferenceLookup = {
    EVENT: none, PLACE: none, OFFER: none,
    ARTICLE: { rows: [
      { id: "a1", slug: "kupale", title: "Купалье", cityId: null },
      { id: "a2", slug: "kupale", title: "Купалье в Минске", cityId: "c-minsk" },
    ], liveIds: new Set(["a2"]) },
    cityIdBySlug: new Map([["minsk", "c-minsk"]]),
  };
  // An archived national article cannot shadow a unique public city target.
  assert.deepEqual(findStaleReferences(refs, lookup), []);
});

test("article links follow the public route: national first, then a single namesake", () => {
  const lookup: ReferenceLookup = {
    EVENT: none, PLACE: none, OFFER: none,
    ARTICLE: { rows: [
      { id: "b1", slug: "twins", title: "Гродненские близнецы", cityId: "c-grodno" },
      { id: "b2", slug: "twins", title: "Брестские близнецы", cityId: "c-brest" },
      { id: "n1", slug: "both", title: "Общая", cityId: null },
      { id: "n2", slug: "both", title: "Гродненская", cityId: "c-grodno" },
      { id: "s1", slug: "solo", title: "Только в Гродно", cityId: "c-grodno" },
    ], liveIds: new Set(["b1", "b2", "n2", "s1"]) },
    cityIdBySlug: new Map([["minsk", "c-minsk"], ["grodno", "c-grodno"]]),
  };
  const link = (value: string, citySlug: string) => ({ kind: "ARTICLE" as const, by: "slug" as const, value, citySlug });
  // Two live namesakes elsewhere answer 404 from Minsk and without a city.
  assert.deepEqual(findStaleReferences([link("twins", "minsk")], lookup), ["Гродненские близнецы"]);
  assert.deepEqual(findStaleReferences([link("twins", "")], lookup), ["Гродненские близнецы"]);
  assert.deepEqual(findStaleReferences([link("twins", "grodno")], lookup), []);
  // Only public rows participate in precedence, even for an archived local slug.
  assert.deepEqual(findStaleReferences([link("both", "minsk")], lookup), []);
  const visible = new Set(lookup.ARTICLE.liveIds);
  const filtered = { ...lookup, ARTICLE: { ...lookup.ARTICLE, liveIds: visible } };
  visible.delete("b1");
  assert.deepEqual(findStaleReferences([link("twins", "grodno")], filtered), []);
  visible.delete("b2");
  assert.deepEqual(findStaleReferences([link("twins", "grodno")], filtered), ["Гродненские близнецы"]);
  assert.deepEqual(findStaleReferences([link("solo", "minsk"), link("solo", "")], lookup), []);
});
