import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Detail and journal pages must not load full-size files for tiny or off-screen pictures (#1409).
const read = (file: string) => readFileSync(file, "utf8");

const nav = read("src/app/(public)/blog/BlogPersistentNav.tsx");
const home = read("src/features/city-home/components/HomeJournalCategoryChips.tsx");
const thumbnail = read("src/components/journal/JournalChipThumbnail.tsx");
for (const source of [nav, home]) {
  assert.doesNotMatch(source, /<img\b/, "category chips use the shared thumbnail variant");
  assert.match(source, /import \{ JournalChipThumbnail \} from "@\/components\/journal\/JournalChipThumbnail"/);
  assert.match(source, /<JournalChipThumbnail\b/);
}
assert.match(thumbnail, /<Image\s+src=\{src\}\s+width=\{36\}\s+height=\{36\}/);
assert.match(thumbnail, /unoptimized=\{!\(src\.startsWith\("\/"\) && canOptimizeWithNextImage\(src\)\)\}/);
assert.match(thumbnail, /loading="lazy"/);

const gallery = read("src/components/media/PublicationMediaColumn.tsx");
assert.equal((gallery.match(/fetchPriority=\{priority \? "high" : undefined\}/g) ?? []).length, 2,
  "both optimized and external images get high priority only when requested");
assert.match(gallery, /<GalleryImage item=\{item\} priority=\{index === 0\}\s*\/>/,
  "only the first full-size slide receives high priority");
assert.match(gallery, /<GalleryImage item=\{item\} priority=\{false\} thumbnail\s*\/>/,
  "gallery thumbnails must remain non-priority");
assert.match(gallery, /loading=\{priority \? "eager" : "lazy"\}/);
assert.match(read("src/components/event-page/EventMediaStack.tsx"), /fetchPriority="high"/);

const eventPage = read("src/components/event-page/EventPageView.tsx");
assert.match(eventPage, /heading=\{<EventHeading data=\{data\} \/>\}/);
assert.match(eventPage, /<PublicationMediaColumn\s+fullPoster/);
assert.match(gallery, /posterSize \? "block h-auto w-full object-contain"/);
assert.match(gallery, /posterSize && index === 0/);
// Redesign: offer pages show the cover the same way as event pages.
assert.match(read("src/components/offers/PublicOfferHero.tsx"), /fullPoster/);
const layout = read("src/components/publication-page/PublicationHeroLayout.tsx");
assert.match(layout, /\{media\}[\s\S]*\{heading\}[\s\S]*\{decision\}/);

const location = read("src/components/shared/LocationBlock.tsx");
assert.match(location, /<iframe\s+srcDoc=\{mapDoc\}\s+loading="lazy"/);
assert.match(location, /<img\s+src=\{mapImageUrl\}\s+loading="lazy"/);

// Keep the category on its own line at phone widths before and after the web font loads.
// Preserve the existing inline desktop layout and hide an orphan separator on phones.
const place = read("src/components/place/marketplace/PlaceHero.tsx");
assert.match(place, /\{categoryLabel && \([\s\S]*?<div className="basis-full sm:basis-auto">\s*<span/,
  "category must reserve a full mobile row and restore auto basis at sm");
assert.match(place, /const hasRating\s*=\s*\(reputationSummary\?\.googleRating != null && \(reputationSummary\.googleCount \?\? 0\) > 0\) \|\|\s*\(rating != null && \(reviewCount \?\? 0\) > 0\);/,
  "both Google and native ratings determine whether the separator has a preceding item");
assert.match(place, /\{hasRating \? \(/, "rating rendering must use the same predicate as the separator");
assert.match(place, /\{ageRange\?\.trim\(\) && \([\s\S]*?\$\{hasRating \? "" : "hidden sm:inline"\}/,
  "hide the age separator on phones when there is no rating");

console.log("detailPagePerf.test.ts: OK");
