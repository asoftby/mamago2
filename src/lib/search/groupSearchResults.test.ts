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

// Source contract: navigation closes the outer sheet, not merely its autocomplete.
const mobileSearch = readFileSync(new URL("../../components/mobile/MobileSearch.tsx", import.meta.url), "utf8");
const mobileSheet = readFileSync(new URL("../../components/mobile/MobileSearchSheet.tsx", import.meta.url), "utf8");
assert.match(mobileSearch, /onQuickLinkNavigate=\{onNavigateAway\}/);
assert.match(mobileSearch, /onClick=\{onNavigateAway\}[\s\S]*?Показать все результаты/);
assert.match(mobileSheet, /onNavigateAway=\{handleSheetClose\}/);

// Source contract: the mobile city chip is the single search entry; shared overlay events still work.
const mobileHeader = readFileSync(new URL("../../components/site/header/MobileHeader.tsx", import.meta.url), "utf8");
const header = readFileSync(new URL("../../components/site/header/Header.tsx", import.meta.url), "utf8");
assert.doesNotMatch(mobileHeader, /dispatchOpenPublicSearch|aria-label="Поиск"/);
assert.match(mobileHeader, /<MobileSearchEntry[\s\S]*?variant="chip"[\s\S]*?onSearchClick=\{\(\) => setIsSearchSheetOpen\(true\)\}/);
assert.match(mobileSheet, /<MobileSearch\b/);
assert.match(mobileHeader, /addEventListener\(OPEN_MOBILE_SEARCH_EVENT, open\)/);
assert.doesNotMatch(mobileHeader, /addEventListener\(OPEN_PUBLIC_SEARCH_EVENT/);
const sharedOpen = header.match(/const openSearch = \(\) => \{([\s\S]*?)\n    \};/)?.[1];
assert.ok(sharedOpen);
assert.match(sharedOpen, /setSearchOverlayOpen\(true\)/);
assert.doesNotMatch(sharedOpen, /matchMedia/);

console.log("groupSearchResults test: OK");
