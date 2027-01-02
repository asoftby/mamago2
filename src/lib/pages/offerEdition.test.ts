import assert from "node:assert/strict";
import { test } from "node:test";
import { assertOfferEditionKept, OfferEditionLockedError } from "./offerEdition";

const edition = {
  type: "LEGAL", slug: "oferta-2027", title: "Оферта", content: "<p>Текст</p>",
  status: "PUBLISHED", visibility: "PUBLIC", publishedAt: new Date("2027-01-01T00:00:00Z"),
} as const;

test("a published offer edition keeps its text, address and availability", () => {
  for (const change of [
    { content: "<p>Другой текст</p>" }, { content: null }, { title: "Новая" }, { slug: "oferta" }, { type: "FAQ" },
    { status: "DRAFT" }, { status: "ARCHIVED" }, { visibility: "PRIVATE" },
  ] as const) assert.throws(() => assertOfferEditionKept(edition, change), OfferEditionLockedError, JSON.stringify(change));
  // The form sends every field back; only a real change is refused.
  assertOfferEditionKept(edition, { ...edition, visibility: "UNLISTED" });
  // An edition taken down before this rule may be published again, but not rewritten.
  assertOfferEditionKept({ ...edition, status: "DRAFT" }, { status: "PUBLISHED" });
  assert.throws(() => assertOfferEditionKept({ ...edition, status: "DRAFT" }, { content: "x" }), OfferEditionLockedError);
});

test("drafts and other pages stay editable", () => {
  assertOfferEditionKept({ ...edition, status: "DRAFT", publishedAt: null }, { content: "x", slug: "oferta-2", status: "PUBLISHED" });
  assertOfferEditionKept({ ...edition, slug: "privacy" }, { content: "x", status: "ARCHIVED" });
});
