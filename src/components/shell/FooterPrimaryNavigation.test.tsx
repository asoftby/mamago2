import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { PRIMARY_NAVIGATION_ITEMS } from "@/lib/discovery/discoveryIntentConfig";
import { FooterPrimaryNavigationList } from "./FooterPrimaryNavigation";

const availableItems = PRIMARY_NAVIGATION_ITEMS.filter(
  (item) => item.navigationEnabled && !item.comingSoon,
);
const html = renderToStaticMarkup(
  <FooterPrimaryNavigationList items={availableItems} citySlug="minsk" />,
);

assert.ok(html.includes('<nav aria-label="Разделы"'));
assert.deepEqual(
  availableItems.map((item) => item.label),
  ["Куда пойти", "Журнал", "Занятия", "Праздник"],
);
assert.ok(html.includes('href="/minsk/events"'));
assert.ok(html.includes('href="/minsk/blog"'));
assert.equal(html.split("border-l").length - 1, 3);
assert.ok(html.includes("lowercase"));

// Every released section is in the footer; each but the first is divided by a line.
assert.equal(html.split("<li").length - 1, 4);
assert.ok(html.includes("min-[769px]:flex-nowrap"));

console.log("FooterPrimaryNavigation.test.tsx: OK");
