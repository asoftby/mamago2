import assert from "node:assert/strict";
import test from "node:test";
import { articleRatingTitle } from "./articleRatingTitle";

test("collection gets its own question, everything else keeps the default", () => {
  assert.equal(articleRatingTitle("COLLECTION"), "Как вам подборка?");
  assert.equal(articleRatingTitle("ARTICLE"), "Полезно?");
  assert.equal(articleRatingTitle("BREAKING_NEWS"), "Полезно?");
  assert.equal(articleRatingTitle(undefined), "Полезно?");
  assert.equal(articleRatingTitle(null), "Полезно?");
});
