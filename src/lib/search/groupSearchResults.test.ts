import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildSearchQuickLinks, groupSearchResults, orderSearchResultsForDisplay } from "./groupSearchResults";
import type { SearchResultItem } from "./types";

const item = (id: string, type: SearchResultItem["type"]): SearchResultItem => ({
  id, type, title: id, url: `/${id}`, imageUrl: null, summaryLine: null, metaLine: "",
});

const results = [item("a1", "article"), item("e1", "activity"), item("p1", "place"), item("e2", "activity"), item("o1", "offer")];

const groups = groupSearchResults(results);
assert.deepEqual(groups.map((g) => g.label), ["События", "Предложения", "Места", "Статьи"]);
assert.deepEqual(groups[0].items.map((i) => i.id), ["e1", "e2"], "relevance order is kept inside a group");
assert.deepEqual(orderSearchResultsForDisplay(results).map((i) => i.id), ["e1", "e2", "o1", "p1", "a1"]);
assert.deepEqual(groupSearchResults([]), []);

const links = buildSearchQuickLinks("minsk");
assert.equal(links[0].href, "/minsk/events?preset=today");
assert.deepEqual(links.map((l) => l.label), ["Куда пойти сегодня", "Завтра", "На выходных", "Журнал"]);
assert.ok(!links.some((l) => l.href === "/me/plan"), "quick links must not include «Мой план»");
assert.deepEqual(buildSearchQuickLinks(null), []);

// Source contract: shared search overlay opens at any width.
const header = readFileSync(new URL("../../components/site/header/Header.tsx", import.meta.url), "utf8");
const sharedOpen = header.match(/const openSearch = \(\) => \{([\s\S]*?)\n    \};/)?.[1];
assert.ok(sharedOpen);
assert.match(sharedOpen, /setSearchOverlayOpen\(true\)/);
assert.doesNotMatch(sharedOpen, /matchMedia/);

console.log("groupSearchResults test: OK");
