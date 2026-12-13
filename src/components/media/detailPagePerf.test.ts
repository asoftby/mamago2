import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Detail and journal pages must not load full-size files for tiny or off-screen pictures (#1409).
const read = (file: string) => readFileSync(file, "utf8");

const nav = read("src/app/(public)/blog/BlogPersistentNav.tsx");
assert.doesNotMatch(nav, /<img/, "category chips use the 36px thumbnail variant");
assert.match(nav, /<JournalChipThumbnail/);
assert.match(read("src/components/media/PublicationMediaColumn.tsx"), /fetchPriority=\{priority \? "high"/);
assert.match(read("src/components/event-page/EventMediaStack.tsx"), /fetchPriority="high"/);
assert.match(read("src/components/shared/LocationBlock.tsx"), /srcDoc=\{mapDoc\}\s+loading="lazy"/);

console.log("detailPagePerf.test.ts: OK");
