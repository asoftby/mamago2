import assert from "node:assert/strict";
import test from "node:test";
import type { ArticleBlockMvp } from "@/lib/publications/articleMvp";
import { findMentions, instagramAccount, quotedNames, websiteHost } from "./articleMentions";
import { clientKey, parseClientKey } from "./model";
import { offerChannels, offerLetter, offerReason, type OfferFacts } from "./offer";

const text = (html: string, id = "t"): ArticleBlockMvp => ({ id, type: "text", text: html });

test("phones and accounts belong to the business named nearby", () => {
  const found = findMentions([
    text(`<h2>1. Кафе «Енотик»</h2><p>Вкусно.</p><p>Телефон: 8 (029) 700-00-01, +375 33 700 00 02</p>
      <p><a href="https://www.instagram.com/enotik.by/">Инстаграм</a></p>
      <h2>Мастерская</h2><p>В «Мастерилке» лепят из глины, <a href="tel:+375297000003">звоните</a>, <a href="https://masterilka.example/kids">сайт</a></p>`),
  ]);
  assert.deepEqual(found.map(({ name, phones, handles }) => ({ name, phones, handles })), [
    { name: "Енотик", phones: ["+375297000001", "+375337000002"], handles: ["@enotik.by"] },
    { name: "Мастерилке", phones: ["+375297000003"], handles: [] },
  ]);
  assert.deepEqual(found[1]!.websites, ["https://masterilka.example/kids"]);
});

test("numbers that are not phones, sources and own links are left out", () => {
  assert.deepEqual(findMentions([
    text(`<p>Билет 8 500 рублей, 2027-01-02, УНП 190000011, <a href="https://source.example/news">по данным издания</a>,
      <a href="https://mamago.by/minsk">афиша</a>, <a href="https://instagram.com/p/abc">пост</a></p>`),
  ]), []);
  assert.equal(websiteHost("https://maps.google.com/x"), null);
  assert.equal(websiteHost("javascript:alert(1)"), null);
  assert.equal(websiteHost("https://www.Enotik.by/a"), "enotik.by");
  assert.equal(instagramAccount("https://instagram.com/reel/abc"), null);
});

test("catalogue cards and contact blocks are found, names in quotes are collected", () => {
  const found = findMentions([
    { id: "a", type: "activityCard", entityType: "PLACE", entityId: "place1" },
    { id: "b", type: "activityCard", entityType: "ROUTE", entityId: "route1" },
    { id: "c", type: "contacts", subject: { id: "s", source: "MANUAL", title: "Каток" }, data: { phones: [{ value: "+375 29 700 00 04" }], socials: [] } },
  ]);
  assert.deepEqual(found.map(({ origin, name, entity }) => [origin, name, entity?.id ?? null]), [["CARD", "", "place1"], ["CONTACTS", "Каток", null]]);
  assert.deepEqual(quotedNames([text("<p>В «Лесной поляне» и &laquo;Дримленд&raquo; весело, в «Дримленд» тоже</p>")]), ["Лесной поляне", "Дримленд"]);
});

const facts: OfferFacts = {
  name: "Енотик", registered: false, article: null, events: 0, similar: 0,
  page: { url: "https://mamago.by/minsk/places/enotik", claimUrl: "https://mamago.by/minsk/places/enotik?invite=abc" },
};
const article = { title: "Куда пойти", url: "https://mamago.by/blog/x" };

test("the letter follows the reason and never promises reach or leads", () => {
  assert.equal(offerReason({ ...facts, article }), "ARTICLE");
  assert.equal(offerReason({ ...facts, events: 2 }), "EVENTS");
  assert.equal(offerReason({ ...facts, registered: true, article }), "PRO");
  const letters = [facts, { ...facts, article }, { ...facts, article, page: null }, { ...facts, page: null }, { ...facts, events: 3 }, { ...facts, registered: true, article }].map(offerLetter);
  for (const letter of letters) {
    assert.match(letter, /^Здравствуйте!/);
    assert.doesNotMatch(letter, /охват|лид|гарант|undefined|null/i);
  }
  assert.match(letters[1]!, /Куда пойти.*mamago\.by\/blog\/x[\s\S]*invite=abc/);
  assert.doesNotMatch(letters[2]!, /invite|places/);
  assert.match(letters[5]!, /PRO/);
  for (const letter of letters.slice(0, 5)) assert.doesNotMatch(letter, /PRO/);
});

test("neighbours are compared only from five places", () => {
  assert.doesNotMatch(offerLetter({ ...facts, similar: 4 }), /Похожих/);
  assert.match(offerLetter({ ...facts, similar: 5 }), /видят статистику: 5\./);
});

test("channels need a contact, keys survive a round trip", () => {
  assert.deepEqual(offerChannels([]), []);
  assert.deepEqual(offerChannels([{ phone: "+375297000001", email: null, handle: "@a" }]), ["TELEGRAM", "VIBER", "INSTAGRAM", "SMS"]);
  for (const kind of ["place", "lead", "business"] as const) assert.deepEqual(parseClientKey(clientKey({ kind, id: "abcdefgh1" })), { kind, id: "abcdefgh1" });
  assert.equal(parseClientKey("x-abcdefgh1"), null);
});
