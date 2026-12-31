import assert from "node:assert/strict";
import { test } from "node:test";
import { scoreArticleSeo } from "./articleSeoScore";

const empty = { title: "", description: "", hasCover: false, coverCaption: "", hasCategory: false, tagCount: 0, slug: "", blocks: [] };

test("пустая статья — 0 баллов, максимум — 100", () => {
  assert.equal(scoreArticleSeo(empty).score, 0);
  assert.equal(scoreArticleSeo(empty).checks.reduce((sum, c) => sum + c.points, 0), 100);
});

test("заполненная статья — 100 баллов", () => {
  const full = {
    title: "а".repeat(50), description: "б".repeat(140), hasCover: true, coverCaption: "фото",
    hasCategory: true, tagCount: 1, slug: "zima-v-minske",
    blocks: [
      { type: "intro", text: "<p>Вступление</p>" },
      { type: "heading", text: "Раз" },
      { type: "heading", text: "Два" },
      { type: "text", text: `<p>${"в".repeat(1500)} <a href="/blog/x">ещё</a></p>` },
    ],
  };
  assert.equal(scoreArticleSeo(full).score, 100);
});
