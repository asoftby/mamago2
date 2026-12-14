import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { articleMetaDescription } from "./articleMetaDescription";

const empty = { excerpt: null, subtitle: " ", blocks: [] };
assert.equal(articleMetaDescription({ ...empty, excerpt: " Анонс " }), "Анонс");
assert.equal(articleMetaDescription({ ...empty, subtitle: "Подзаголовок" }), "Подзаголовок");
assert.equal(
  articleMetaDescription({ ...empty, blocks: [
    { type: "heading", text: "Заголовок" },
    { type: "text", text: "<p>&nbsp;</p>" },
    { type: "text", text: "<p>Идём <b>пешком</b> по парку.</p>" },
  ] }),
  "Идём пешком по парку.",
);
const long = articleMetaDescription({ ...empty, blocks: [{ type: "intro", text: "слово ".repeat(60) }] })!;
assert.ok(long.length <= 160 && long.endsWith("слово…"), long);
assert.equal(articleMetaDescription(empty), undefined);
assert.equal(
  articleMetaDescription({ ...empty, subtitle: "__breaking_news__", blocks: [{ type: "text", text: "Новость" }] }),
  "Новость",
);

for (const path of ["src/app/(public)/[city]/blog/[slug]/page.tsx", "src/app/(public)/blog/[slug]/page.tsx"]) {
  assert.match(readFileSync(path, "utf8"), /seoDescription\?\.trim\(\) \|\| articleMetaDescription\(mvp\)/, path);
}
console.log("articleMetaDescription tests passed");
