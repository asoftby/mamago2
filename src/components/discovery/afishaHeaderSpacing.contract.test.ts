import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const city = readFileSync(new URL("../city/CityDiscoveryShell.tsx", import.meta.url), "utf8");
const chips = readFileSync(new URL("./EventQuickFilters.tsx", import.meta.url), "utf8");
const desktop = readFileSync(new URL("./RefinementFiltersButtonCompact.tsx", import.meta.url), "utf8");
const mobile = readFileSync(new URL("../mobile/MobileFilterButton.tsx", import.meta.url), "utf8");

assert.match(city, /<div className="flex items-center justify-between gap-3">\s*<H1[^>]*><CityTitle/);
assert.match(city, /\{filterButton\}/);
// Shadow room lives inside the scroller (pt-2/pb-6) and is offset by margins: outer spacing stays 24px.
assert.match(chips, /-mx-4 -mt-2 mb-0 flex items-center gap-3 overflow-x-auto scroll-smooth px-4 pb-6 pt-2/);
assert.doesNotMatch(chips, /scroll-smooth pb-3 pt-0/);
assert.ok(desktop.includes("h-[5px] w-[5px] rounded-full bg-red-500"));
assert.match(mobile, /SlidersHorizontal/);
console.log("Afisha title / quick filters presentation: OK");
