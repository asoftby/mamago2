import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { prisma as db } from "@/lib/prisma";
import { loadClassCard } from "@/server/offers/classCard.service";
import { getParentBookings } from "@/server/services/booking/parentBookings.service";
import { listAttendedExperienceVisits } from "@/server/services/experience/experience.service";
import { loadBusinessReviews, setBusinessPublicReply } from "./businessPlaceReviews.service";
import { moderatePublicReview } from "./moderatePublicReview.service";
import { canReviewOffer, loadBookingReviewStates } from "./offerReviewAccess";
import { submitPublicReview } from "./publicReview.service";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl || !["127.0.0.1", "localhost"].includes(new URL(databaseUrl).hostname)) {
  throw new Error("offer review tests require a disposable localhost PostgreSQL DATABASE_URL");
}
const run = randomUUID().slice(0, 8);
const [owner, otherOwner, parent, stranger, moderator] = ["owner", "other", "parent", "stranger", "moderator"].map((name) => `or-${name}-${run}`);
let businessId = "", foreignBusinessId = "", placeId = "", offerId = "", onlineId = "";
const day = 86_400_000;

const book = (data: { offerId: string; status: "NEW" | "CONFIRMED" | "COMPLETED" | "CANCELLED"; userId?: string; startsAt?: Date }) =>
  db.bookingRequest.create({ data: {
    businessId, publicationType: "OFFER", userId: parent, customerName: "Мария", customerPhone: "+375291234567", ...data,
  } });
const allowed = (userId: string, id = offerId) => db.$transaction((tx) => canReviewOffer(tx, userId, id));
const review = (id: string, rating = 5) => db.$transaction((tx) => submitPublicReview(tx, {
  user: { id: parent, displayName: "Мария", email: "x@example.test", phoneVerifiedAt: new Date() },
  target: { type: "OFFER", id }, rating, text: "Дочке нравится",
}));
const publish = async (row: { id: string; updatedAt: Date }) =>
  assert.equal(await moderatePublicReview(row.id, { action: "publish", version: row.updatedAt.toISOString(), moderatorId: moderator }), true);

before(async () => {
  await db.user.createMany({ data: [owner, otherOwner, parent, stranger, moderator].map((id) => ({ id, email: `${id}@example.test` })) });
  businessId = (await db.business.create({ data: { name: `or-${run}`, ownerUserId: owner } })).id;
  foreignBusinessId = (await db.business.create({ data: { name: `or-foreign-${run}`, ownerUserId: otherOwner } })).id;
  placeId = (await db.place.create({ data: {
    title: `OR place ${run}`, shortDesc: "Test", createdByUserId: owner, ownerBusinessId: businessId,
    status: "PUBLISHED", activityTypes: [], ageTags: [], visitFormats: [],
  } })).id;
  const base = { kind: "SERVICE" as const, productType: "REGULAR_ACTIVITY" as const, status: "PUBLISHED" as const, bookingEnabled: true, bookingMode: "REQUEST_ONLY" as const };
  offerId = (await db.offer.create({ data: { ...base, title: `OR ${run}`, slug: `or-${run}`, placeId, classFormat: "OFFLINE" } })).id;
  onlineId = (await db.offer.create({ data: { ...base, title: `OR online ${run}`, slug: `or-online-${run}`, ownerBusinessId: businessId, classFormat: "ONLINE" } })).id;
});

after(async () => {
  const offers = { in: [offerId, onlineId] };
  await db.feedbackReaction.deleteMany({ where: { targetId: offers } });
  await db.feedbackPublicRatingSummary.deleteMany({ where: { targetId: offers } });
  await db.bookingRequest.deleteMany({ where: { offerId: offers } });
  await db.experience.deleteMany({ where: { userId: parent } });
  await db.planItem.deleteMany({ where: { userId: parent } });
  await db.offer.deleteMany({ where: { id: offers } });
  await db.place.delete({ where: { id: placeId } });
  await db.business.deleteMany({ where: { id: { in: [businessId, foreignBusinessId] } } });
  await db.user.deleteMany({ where: { id: { in: [owner, otherOwner, parent, stranger, moderator] } } });
  await db.$disconnect();
});

test("отзыв доступен только после подтверждения заявки, а у записи с датой только после неё", async () => {
  assert.equal(await allowed(parent), false);
  const request = await book({ offerId, status: "NEW" });
  assert.equal(await allowed(parent), false);
  await db.bookingRequest.update({ where: { id: request.id }, data: { status: "CONFIRMED", startsAt: new Date(Date.now() + day) } });
  assert.equal(await allowed(parent), false);
  await db.bookingRequest.update({ where: { id: request.id }, data: { startsAt: new Date(Date.now() - day) } });
  assert.equal(await allowed(parent), true);
  assert.equal(await allowed(parent, onlineId), false);
  assert.equal(await allowed(stranger), false);
  await db.bookingRequest.update({ where: { id: request.id }, data: { status: "CANCELLED" } });
  assert.equal(await allowed(parent), false);
  await db.bookingRequest.update({ where: { id: request.id }, data: { status: "CONFIRMED" } });
});

test("отметка посещения в плане сама по себе не даёт написать отзыв о предложении", async () => {
  const item = await db.planItem.create({ data: { userId: parent, offerId: onlineId, date: "2026-12-01" } });
  await db.experience.create({ data: {
    userId: parent, sourcePlanItemId: item.id, entityType: "OFFER", entityId: onlineId, plannedDate: "2026-12-01", attendance: "ATTENDED", attendanceConfirmedAt: new Date(),
  } });
  const visit = async () => (await listAttendedExperienceVisits({ userId: parent })).find((row) => row.entityId === onlineId);
  assert.equal((await visit())?.canSubmitPublicReview, false);
  await book({ offerId: onlineId, status: "CONFIRMED" });
  assert.equal((await visit())?.canSubmitPublicReview, true);
});

test("один отзыв на предложение: форма у одной заявки, карточка показывает его после модерации", async () => {
  const older = (await db.bookingRequest.findFirstOrThrow({ where: { offerId } })).id;
  const newer = (await book({ offerId, status: "COMPLETED" })).id;
  assert.deepEqual([...(await loadBookingReviewStates(parent, [older, newer])).entries()], [[newer, { status: null, rejectionReason: null }]]);
  assert.equal((await loadBookingReviewStates(stranger, [older, newer])).size, 0);

  const row = await review(offerId);
  assert.equal((await review(offerId, 1)).conflict, true);
  assert.equal((await loadClassCard(offerId))?.reviews, undefined);
  const parentBookings = await getParentBookings(parent);
  assert.equal(parentBookings.completed.find((item) => item.id === newer)?.offerReview?.status, "PENDING");
  assert.equal(parentBookings.active.find((item) => item.id === older)?.offerReview, undefined);

  await publish(row);
  const card = await loadClassCard(offerId);
  assert.equal(card?.reviews?.count, 1);
  assert.equal(card?.reviews?.average, null);
  assert.equal(card?.reviews?.items[0].text, "Дочке нравится");
});

test("отвечает только организатор предложения, в том числе занятия без места", async () => {
  await publish(await review(onlineId, 4));
  const inbox = await loadBusinessReviews(businessId);
  assert.deepEqual(inbox.reviews.map((row) => [row.targetType, row.targetId]).sort(), [["OFFER", offerId], ["OFFER", onlineId]].sort());
  assert.ok(inbox.reviews.find((row) => row.targetId === onlineId)?.target.href?.endsWith(`/minsk/offers/or-online-${run}`));
  assert.equal((await loadBusinessReviews(foreignBusinessId)).reviews.length, 0);
  for (const row of inbox.reviews) {
    assert.equal(await setBusinessPublicReply(foreignBusinessId, row.id, "Чужой ответ"), false);
    assert.equal(await setBusinessPublicReply(businessId, row.id, "Спасибо!"), true);
    assert.equal((await loadClassCard(row.targetId))?.reviews?.items[0].businessReply, "Спасибо!");
  }
  assert.equal((await loadBusinessReviews(businessId)).stats.withoutReply, 0);
  assert.equal(await setBusinessPublicReply(businessId, inbox.reviews[0].id, null), true);
  assert.equal((await loadBusinessReviews(businessId)).stats.withoutReply, 1);
});
