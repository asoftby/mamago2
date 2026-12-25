import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { HomeJournalCategoryChips } from "./HomeJournalCategoryChips";

test("home journal shows linked image-led pills from actual categories", () => {
  const html = renderToStaticMarkup(<HomeJournalCategoryChips citySlug="minsk" categories={[
    { id: "a", slug: "routes", name: "Маршруты", thumbnailUrl: "/routes.jpg", hasNewArticle: false },
    { id: "b", slug: "reviews", name: "Обзоры", thumbnailUrl: null, hasNewArticle: false },
  ]} />);
  assert.match(html, /Категории журнала/);
  assert.match(html, /\bh-11\b/);
  assert.match(html, /\bsize-9\b/);
  assert.match(html, /\/minsk\/blog\/category\/routes/);
  assert.match(html, /\/minsk\/blog\/category\/reviews/);
  assert.match(html, /\/_next\/image\?url=%2Froutes\.jpg&amp;w=(?:48|96)&amp;q=75/);
  assert.doesNotMatch(html, />Все</, "the section arrow already leads to all articles");
});

test("empty category source renders no strip", () => {
  const html = renderToStaticMarkup(<HomeJournalCategoryChips citySlug="minsk" categories={[]} />);
  assert.equal(html, "");
});

test("home journal thumbnails use the same small lazy optimized sources for local covers", () => {
  const html = renderToStaticMarkup(<HomeJournalCategoryChips citySlug="minsk" categories={[
    { id: "a", slug: "routes", name: "Маршруты", thumbnailUrl: "/api/media/file/cover.webp", hasNewArticle: false },
  ]} />);
  const images = html.match(/<img\b[^>]*>/g) ?? [];
  assert.equal(images.length, 1);
  for (const image of images) {
    assert.match(image, /loading="lazy"/);
    assert.match(image, /width="36"/);
    assert.match(image, /height="36"/);
    assert.match(image, /srcSet="[^"]*\/_next\/image\?url=%2Fapi%2Fmedia%2Ffile%2Fcover.webp/);
    assert.doesNotMatch(image, /\bsrc="\/api\/media\/file\/cover.webp"/);
  }
});

test("external thumbnail URLs retain direct loading", () => {
  const html = renderToStaticMarkup(<HomeJournalCategoryChips citySlug="minsk" categories={[
    { id: "a", slug: "reviews", name: "Обзоры", thumbnailUrl: "https://example.com/cover.jpg", hasNewArticle: false },
  ]} />);
  assert.match(html, /src="https:\/\/example.com\/cover.jpg"/);
  assert.doesNotMatch(html, /\/_next\/image\?/);
});
