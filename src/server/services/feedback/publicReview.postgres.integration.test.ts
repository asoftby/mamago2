import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { submitPublicReview, loadRatingSummaries, visibleReviewPlan } from "./publicReview.service";
import { moderatePublicReview } from "./moderatePublicReview.service";
import { loadBusinessPlaceReviews, setBusinessPublicPlaceReply } from "./businessPlaceReviews.service";
import { loadPublicReviews } from "./publicEventReviews.service";
import { confirmPlanExperience, listPendingExperienceCandidates, listAttendedExperienceVisits, submitExperienceFeedback, serializeExperience } from "../experience/experience.service";
import { syncPlanExperienceReaction } from "./syncPlanFeedback.service";

// Intentionally refuse any database other than the dedicated local fixture DB.
async function main() {
const url = new URL(process.env.DATABASE_URL ?? "invalid:");
if (url.hostname !== "127.0.0.1" || url.pathname !== "/feedback_test" || url.username !== "feedback_test") throw new Error("Dedicated feedback_test DB required");
const marker = randomUUID();
const users = await Promise.all(Array.from({ length: 7 }, (_, i) => prisma.user.create({ data: { email: `${marker}-${i}@example.invalid`, role: i === 6 ? "ADMIN" : "USER" } })));
const owner = users[0]!;
const moderator = users[6]!;
const phoneVerifiedAt = new Date();
const business = await prisma.business.create({ data: { name: "Fixture business", ownerUserId: moderator.id } });
const foreignBusiness = await prisma.business.create({ data: { name: "Foreign business", ownerUserId: users[5]!.id } });
const place = await prisma.place.create({ data: { title: `Fixture ${marker}`, shortDesc: "fixture", createdByUserId: moderator.id, ownerBusinessId: business.id, status: "PUBLISHED" } });
const offer = await prisma.offer.create({ data: { title: "Fixture offer", placeId: place.id, kind: "SERVICE", productType: "PLACE_VISIT", status: "PUBLISHED" } });
const event = await prisma.activity.create({ data: { title: "Fixture event", shortDesc: "fixture", ownerUserId: moderator.id, type: "EVENT", scheduleMode: "ONE_TIME", ageTags: [] } });
const targets = [{ type: "EVENT", id: event.id }, { type: "PLACE", id: place.id }, { type: "OFFER", id: offer.id }] as const;
try {
  // Old text and even a legacy PUBLISHED status do not confer public consent.
  const legacy = await prisma.feedbackReaction.create({ data: { actorKey: `user:${owner.id}`, userId: owner.id, targetType: "EVENT", targetId: event.id, occurrenceKey: "old-visit", value: 1, source: "PLAN", review: { create: { text: "Private historical comment", status: "PUBLISHED" } } } });
  assert.equal((await loadPublicReviews("EVENT", event.id)).count, 0);
  assert.equal((await loadPublicReviews("EVENT", event.id)).reviews.length, 0);
  const old = await prisma.feedbackReview.findUniqueOrThrow({ where: { reactionId: legacy.id } });
  assert.equal(await moderatePublicReview(old.id, { action: "reject", reason: "not public", version: old.updatedAt.toISOString(), moderatorId: moderator.id }), false);
  // All three real plan target types create private attendance and reaction rows.
  const items = await Promise.all(targets.map(target => prisma.planItem.create({ data: { userId: owner.id, date: "2026-12-01", ...(target.type === "EVENT" ? { activityId: target.id } : target.type === "PLACE" ? { placeId: target.id } : { offerId: target.id }) } })));
  const pending = await listPendingExperienceCandidates({ userId: owner.id, today: "2026-12-09", take: 3 });
  assert.equal(pending.length, 3);
  for (const [i, item] of items.entries()) {
    const visit = await confirmPlanExperience({ userId: owner.id, planItemId: item.id, attendance: "ATTENDED", today: "2026-12-09" });
    assert.equal(visit.entityType, targets[i]!.type);
    assert.equal(visit.entityId, targets[i]!.id);
    const rated = await submitExperienceFeedback({ userId: owner.id, experienceId: visit.id, sentiment: "LIKE", comment: "personal only" });
    await syncPlanExperienceReaction({ userId: owner.id, experience: rated });
  }
  assert.equal((await listAttendedExperienceVisits({ userId: owner.id })).length, 3);
  for (const target of targets) {
    const submit = (user: typeof owner, rating: number) => prisma.$transaction(tx => submitPublicReview(tx, { user: { ...user, phoneVerifiedAt }, target, rating, text: "Public fixture", visit: { sentiment: "LIKE", familyId: null } }));
    const first = await submit(owner, 5);
    assert.equal(first.status, "PENDING");
    assert.equal(first.conflict, false);
    assert.equal((await submit(owner, 5)).conflict, false);
    assert.equal((await submit(owner, 1)).conflict, true);
    const changedText = await prisma.$transaction(tx => submitPublicReview(tx, {
      user: { ...owner, phoneVerifiedAt }, target, rating: 5, text: "Different text",
    }));
    assert.equal(changedText.conflict, true);
    assert.equal(changedText.text, first.text);
    assert.equal((await submit(owner, 1)).id, first.id);
    assert.equal((await submit(owner, 1)).rating, 5);
    assert.equal((await loadPublicReviews(target.type, target.id)).count, 0);
    if (target.type === "PLACE") {
      assert.equal((await loadBusinessPlaceReviews(business.id)).reviews.length, 0);
      assert.equal(await setBusinessPublicPlaceReply(business.id, first.id, "Pending"), false);
    }
    const decisions = await Promise.all([1, 2].map(() => moderatePublicReview(first.id, { action: "publish", version: first.updatedAt.toISOString(), moderatorId: moderator.id })));
    assert.equal(decisions.filter(Boolean).length, 1);
    assert.equal(await prisma.notification.count({ where: { userId: owner.id, metadata: { path: ["reviewId"], equals: first.id } } }), 1);
    let published = await prisma.feedbackReview.findUniqueOrThrow({ where: { id: first.id } });
    assert.equal((await loadPublicReviews(target.type, target.id)).count, 1);
    if (target.type === "PLACE") {
      const inbox = await loadBusinessPlaceReviews(business.id);
      assert.equal(inbox.stats.total, 1);
      assert.equal(inbox.stats.withoutReply, 1);
      assert.equal(inbox.reviews[0]?.id, first.id);
      assert.equal((await loadBusinessPlaceReviews(foreignBusiness.id)).reviews.length, 0);
      assert.equal(await setBusinessPublicPlaceReply(foreignBusiness.id, first.id, "Not mine"), false);
      assert.equal(await setBusinessPublicPlaceReply(business.id, first.id, "Thanks!"), true);
      assert.equal((await loadBusinessPlaceReviews(business.id, { hasReply: "true" })).reviews[0]?.ownerReplyText, "Thanks!");
      assert.equal((await loadBusinessPlaceReviews(business.id, { source: "google" })).reviews.length, 0);
      assert.equal((await loadPublicReviews("PLACE", place.id)).reviews[0]?.businessReply, "Thanks!");
      assert.equal(await setBusinessPublicPlaceReply(business.id, first.id, null), true);
      assert.equal((await loadBusinessPlaceReviews(business.id)).stats.withoutReply, 1);
      assert.equal((await loadPublicReviews("PLACE", place.id)).reviews[0]?.businessReply, null);
      published = await prisma.feedbackReview.findUniqueOrThrow({ where: { id: first.id } });
    }
    assert.equal((await loadRatingSummaries(target.type, [target.id])).size, 0);
    for (const [i, user] of users.slice(1, 5).entries()) {
      const review = await submit(user, i + 1);
      assert.equal(await moderatePublicReview(review.id, { action: "publish", version: review.updatedAt.toISOString(), moderatorId: moderator.id }), true);
    }
    assert.deepEqual((await loadRatingSummaries(target.type, [target.id])).get(target.id), { rating: 3, reviewsCount: 5 });
    assert.equal((await loadPublicReviews(target.type, target.id)).average, 3);
    assert.equal(await moderatePublicReview(first.id, { action: "reject", reason: "fixture hide", version: published.updatedAt.toISOString(), moderatorId: moderator.id }), true);
    assert.equal((await loadPublicReviews(target.type, target.id)).count, 4);
    assert.equal((await loadRatingSummaries(target.type, [target.id])).size, 0);
    const resubmitted = await submit(owner, 4);
    assert.equal(resubmitted.status, "PENDING");
    assert.equal(resubmitted.conflict, false);
    assert.equal(await moderatePublicReview(resubmitted.id, { action: "publish", version: published.updatedAt.toISOString(), moderatorId: moderator.id }), false);
    assert.equal(await moderatePublicReview(resubmitted.id, { action: "publish", version: resubmitted.updatedAt.toISOString(), moderatorId: moderator.id }), true);
    assert.deepEqual((await loadRatingSummaries(target.type, [target.id])).get(target.id), { rating: 2.8, reviewsCount: 5 });
  }
  assert.ok((await listAttendedExperienceVisits({ userId: owner.id })).every(visit => visit.publicReviewStatus === "PUBLISHED"));
  // An attendee can lose access to the underlying plan even while owning the visit.
  const family = await prisma.family.create({ data: { memberships: { create: [
    { userId: owner.id }, { userId: users[1]!.id },
  ] } } });
  const shared = await prisma.planItem.create({ data: {
    userId: users[1]!.id, familyId: family.id, visibility: "FAMILY", activityId: event.id, date: "2026-12-02",
  } });
  const previousReads = process.env.FAMILY_CORE_READS;
  process.env.FAMILY_CORE_READS = "1";
  try {
    const confirm = () => confirmPlanExperience({ userId: owner.id, planItemId: shared.id, attendance: "ATTENDED", today: "2026-12-09" });
    await prisma.planItem.update({ where: { id: shared.id }, data: { status: "CANCELLED" } });
    await assert.rejects(confirm, { code: "not_found" });
    await prisma.planItem.update({ where: { id: shared.id }, data: { status: shared.status } });
    const visit = await confirm();
    await submitExperienceFeedback({ userId: owner.id, experienceId: visit.id, sentiment: "LIKE", comment: "Never shared" });
    const replay = await confirmPlanExperience({ userId: users[1]!.id, planItemId: shared.id, attendance: "ATTENDED", today: "2026-12-09" });
    assert.equal(serializeExperience(replay, users[1]!.id).feedbackComment, null);
    await assert.rejects(submitExperienceFeedback({ userId: users[1]!.id, experienceId: visit.id, sentiment: "LIKE", comment: "Never shared" }), { code: "not_found" });
    const authorView = (await listAttendedExperienceVisits({ userId: owner.id })).find(v => v.id === visit.id);
    const familyView = (await listAttendedExperienceVisits({ userId: users[1]!.id })).find(v => v.id === visit.id);
    assert.equal(authorView?.feedbackComment, "Never shared");
    assert.ok(familyView);
    assert.equal(familyView.feedbackComment, null);
    assert.equal(familyView.feedbackSentiment, null);
    assert.equal(familyView.feedbackAt, null);
    assert.equal(familyView.canSubmitPublicReview, false);
    assert.equal(familyView.canCorrectAttendance, false);
    const check = () => prisma.$transaction(tx => visibleReviewPlan(tx, owner.id, visit.sourcePlanItemId));
    assert.equal((await check())?.activityId, event.id);
    await prisma.planItem.update({ where: { id: shared.id }, data: { visibility: "PRIVATE" } });
    assert.equal(await check(), null);
    await prisma.planItem.update({ where: { id: shared.id }, data: { visibility: "FAMILY" } });
    await prisma.familyMembership.updateMany({ where: { familyId: family.id, userId: owner.id }, data: { leftAt: new Date() } });
    assert.equal(await check(), null);
  } finally {
    if (previousReads === undefined) delete process.env.FAMILY_CORE_READS;
    else process.env.FAMILY_CORE_READS = previousReads;
  }
  await prisma.placeReview.create({ data: { placeId: place.id, source: "GOOGLE", authorName: "Legacy fixture", rating: 4, publishedAt: new Date() } });
  assert.equal((await loadBusinessPlaceReviews(business.id, { source: "google" })).reviews.length, 1);
  assert.equal((await loadBusinessPlaceReviews(business.id)).stats.total, 6);
  // Cascading reaction deletion must decrement each counter, including when the parent row is gone.
  await prisma.feedbackReaction.deleteMany({ where: { userId: users[1]!.id, occurrenceKey: "public-review" } });
  for (const target of targets) assert.equal((await loadPublicReviews(target.type, target.id)).count, 4);
  console.log("Public reviews: consent, three targets, dedup, CAS, notification, threshold, hide/re-submit, cascade PASS");
} finally {
  // The container is disposable; do not mutate any non-test database.
  await prisma.$disconnect();
}

}
void main().catch(error => { console.error(error); process.exitCode = 1; });
