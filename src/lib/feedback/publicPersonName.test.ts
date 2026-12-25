import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { publicPersonName } from "./publicPersonName";

assert.equal(publicPersonName(" Студия «Радуга» "), "Студия «Радуга»");
for (const hidden of ["parent@example.invalid", "Анна <anna@example.invalid>", "  ", "", null, undefined]) {
  assert.equal(publicPersonName(hidden), null, `must not be shown publicly: ${hidden}`);
}

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
for (const route of [
  "business/reviews/place-reviews/[id]/reply",
  "admin/moderation/reviews/place-reviews/[id]/reply",
  "admin/reviews/place-reviews/[id]/reply",
]) {
  const source = read(`../../app/api/${route}/route.ts`);
  assert.match(source, /ownerReplyAuthorName: publicPersonName\((?:business|review\.place\.ownerBusiness\?)\.name\)/, `${route}: signed by the business`);
  assert.doesNotMatch(source, /user\.email/, `${route}: account email is never stored as a signature`);
}
for (const page of ["../../app/(public)/[city]/places/[slug]/page.tsx", "../../app/(public)/me/places/[id]/preview/page.tsx"]) {
  assert.match(read(page), /\.\.\.nativeReviews, \.\.\.safePlaceReviews,/, `${page}: names are filtered before display`);
}

// Отзывы и рейтинг места не выдаются за отзывы о предложении.
const offerPage = read("../offer/offerPageData.ts");
assert.doesNotMatch(offerPage, /placeReview|averageRating|reviewsCount/);

console.log("public person name contracts: OK");
