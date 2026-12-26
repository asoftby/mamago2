import assert from "node:assert/strict";
import { publicReviewInput, publicReviewModerationInput } from "./publicReview";
import { readFileSync } from "node:fs";
for (const rating of [1,2,3,4,5]) assert.ok(publicReviewInput.safeParse({rating, consent:true}).success);
for (const rating of [0,6,2.5,-1,"5"]) assert.equal(publicReviewInput.safeParse({rating,consent:true}).success,false);
assert.equal(publicReviewInput.safeParse({rating:5,consent:false}).success,false);
assert.equal(publicReviewInput.safeParse({rating:5}).success,false);
assert.equal(publicReviewModerationInput.safeParse({action:"reject",reason:" ",version:"2026-12-09T12:00:00.000Z"}).success,false);
assert.ok(publicReviewModerationInput.safeParse({action:"publish",version:"2026-12-09T12:00:00.000Z"}).success);
const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
assert.doesNotMatch(read("../../server/services/feedback/syncPlanFeedback.service.ts"), /feedbackReview\.upsert/);
assert.match(read("../../server/services/feedback/publicEventReviews.service.ts"), /status: "PUBLISHED", publicationConsentAt: \{ not: null \}/);
assert.match(read("../../server/services/feedback/moderatePublicReview.service.ts"), /publicationConsentAt: \{ not: null \}/);
assert.match(read("../../app/api/plan/experiences/[id]/public-review/route.ts"), /userId: user.id, attendance: "ATTENDED"/);

import { planReviewTarget, reviewConflictMessage } from "./reviewTarget";
assert.deepEqual(planReviewTarget({ activityId: "e", placeId: "p" }), { type: "EVENT", id: "e" });
assert.deepEqual(planReviewTarget({ offerId: "o", placeId: "p" }), { type: "OFFER", id: "o" });
assert.deepEqual(planReviewTarget({ placeId: "p" }), { type: "PLACE", id: "p" });
assert.equal(planReviewTarget({}), null);

const visits = read("../../features/my-plan/components/v3/PlanVisitsScreen.tsx");
assert.doesNotMatch(visits, /(?:privateComment|initialComment)=\{visit\.feedbackComment/);
assert.match(visits, /privateComment=\{visit\.commentSavedHere\}/);
assert.match(visits, /await postExperienceFeedback[\s\S]*?result === "error"[\s\S]*?return;[\s\S]*?commentSavedHere: comment/);
assert.match(read("../../app/api/plan/experiences/[id]/public-review/route.ts"), /visibleReviewPlan\(tx, user.id, visit.sourcePlanItemId\)/);
for (const route of ["plan/experiences/[id]/public-review", "places/[id]/reviews"]) {
  assert.match(read(`../../app/api/${route}/route.ts`), /if \(\w+\.conflict\).*"REVIEW_CONFLICT".*status: 409/);
}
assert.match(read("../../components/place/ReviewForm.tsx"), /"REVIEW_CONFLICT"\) \{\s*(?:setError|toast.error)\(reviewConflictMessage\(\w+\.status\)\);\s*return;/);
assert.match(read("../../features/my-plan/components/v3/planExperienceApi.ts"), /"REVIEW_CONFLICT"\) return \{ kind: "error", message: reviewConflictMessage\(body\.status\) \}/);
assert.match(reviewConflictMessage("PENDING"), /уже на модерации.*не сохранены/);
assert.match(reviewConflictMessage("PUBLISHED"), /уже опубликован.*не сохранены/);
console.log("public review contracts: OK");

// Public and preview Google visibility must be applied before pagination.
for (const path of ["../../app/(public)/[city]/places/[slug]/page.tsx", "../../app/(public)/me/places/[id]/preview/page.tsx"]) {
  const page = read(path);
  const query = page.slice(page.indexOf("const placeReviews ="), page.indexOf("const reviewStats ="));
  assert.match(query, /!googleReviewsEnabled \? \{ source: "MAMAGO"/);
  assert.match(query, /take: 20/);
}
const moderationList = read("../../app/api/admin/moderation/reviews/event-reviews/route.ts");
assert.match(moderationList, /status === "PENDING" \? Promise.resolve\(null\) : prisma.feedbackReview.count/);
assert.match(moderationList, /pendingCount: separatePendingCount \?\? total/);
