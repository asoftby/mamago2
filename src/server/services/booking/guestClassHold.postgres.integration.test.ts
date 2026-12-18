/**
 * LX-04: anonymous «Занятия» holds are bounded per hold and per identity,
 * atomically under parallel requests, without breaking replay or
 * double-booking protection. Disposable localhost PostgreSQL only.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import prisma from "@/lib/prisma";
import { createPublicClassSlotBooking } from "./booking.service";
import { updateBookingStatus } from "./bookingQuery.service";
import { expireOfferHolds } from "@/server/offers/expireOfferHolds";
import {
  GUEST_CLASS_HOLD_MINUTES,
  GUEST_CLASS_HOLDS_PER_HOUR,
  GUEST_CLASS_MAX_SEATS,
  GuestClassHoldLimitError,
} from "./guestClassHoldPolicy";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl || !["127.0.0.1", "localhost"].includes(new URL(databaseUrl).hostname)) {
  throw new Error("guest class hold tests require a disposable localhost PostgreSQL DATABASE_URL");
}
process.env.APP_ENV = "test";

const run = randomUUID().slice(0, 8);
const ownerId = `guest-hold-owner-${run}`;
const signedInId = `guest-hold-user-${run}`;
let businessId = "";
let placeId = "";
let offerId = "";
const startsAt = new Date(Date.now() + 7 * 86_400_000);
startsAt.setUTCHours(9, 0, 0, 0);
const endsAt = new Date(startsAt.getTime() + 60 * 60_000);
/** One phone may enrol once per session, so repeated holds go to separate sessions. */
const slot = (index: number) => ({
  startAt: new Date(startsAt.getTime() + index * 60 * 60_000),
  endAt: new Date(endsAt.getTime() + index * 60 * 60_000),
  capacity: 100,
});
let phoneSeq = 0;
const smallOfferIds: string[] = [];
const phone = () => `+37529${run.replace(/\D/g, "").padEnd(4, "7").slice(0, 4)}${String(100 + phoneSeq++).padStart(3, "0")}`;

before(async () => {
  await prisma.user.create({ data: { id: ownerId, email: `${ownerId}@example.test` } });
  await prisma.user.create({ data: { id: signedInId, email: `${signedInId}@example.test` } });
  businessId = (await prisma.business.create({ data: {
    name: `guest-hold-${run}`, ownerUserId: ownerId, status: "APPROVED", operationalStatus: "ACTIVE",
  } })).id;
  placeId = (await prisma.place.create({ data: {
    title: `Guest hold place ${run}`, shortDesc: "Test place", createdByUserId: ownerId,
    ownerBusinessId: businessId, activityTypes: [], ageTags: [], visitFormats: [], status: "PUBLISHED",
  } })).id;
  offerId = (await prisma.offer.create({ data: {
    kind: "SERVICE", productType: "ONE_TIME_ACTIVITY", title: `Guest hold ${run}`,
    placeId, status: "PUBLISHED", bookingEnabled: true, bookingMode: "USE_PUBLICATION_DATES",
    offerBooking: { create: { scheduleKind: "DATED_SESSIONS", leadTimeHours: 0, capacity: 100 } },
    sessions: { create: Array.from({ length: 12 }, (_, index) => slot(index)) },
  } })).id;
});

after(async () => {
  await prisma.rateLimitEntry.deleteMany({ where: { key: { startsWith: "class_hold_guest_" } } });
  await prisma.bookingActivity.deleteMany({ where: { booking: { offerId } } });
  await prisma.bookingActivity.deleteMany({ where: { booking: { offerId: { in: smallOfferIds } } } });
  await prisma.bookingAllocation.deleteMany({ where: { bookingRequest: { offerId: { in: [offerId, ...smallOfferIds] } } } }).catch(() => undefined);
  await prisma.bookingRequest.deleteMany({ where: { offerId: { in: [offerId, ...smallOfferIds] } } });
  await prisma.offer.deleteMany({ where: { id: { in: [offerId, ...smallOfferIds] } } });
  await prisma.place.deleteMany({ where: { id: placeId } });
  await prisma.business.deleteMany({ where: { id: businessId } });
  await prisma.user.deleteMany({ where: { id: { in: [ownerId, signedInId] } } });
  await prisma.$disconnect();
});

function book(input: { customerPhone: string; seats?: number; userId?: string | null; idempotencyKey?: string; trustedIp?: string | null; session?: number }) {
  const { startAt, endAt } = slot(input.session ?? 0);
  return createPublicClassSlotBooking({
    offerId, startsAt: startAt, endsAt: endAt, customerName: "Guest Parent",
    seats: input.seats ?? 1,
    customerPhone: input.customerPhone,
    userId: input.userId ?? null,
    idempotencyKey: input.idempotencyKey,
    trustedIp: input.trustedIp ?? null,
  });
}

test("guest cannot hold more than the seat cap; nothing is created", async () => {
  const before = await prisma.bookingRequest.count({ where: { offerId } });
  await assert.rejects(book({ customerPhone: phone(), seats: GUEST_CLASS_MAX_SEATS + 1 }),
    (error: unknown) => error instanceof GuestClassHoldLimitError && error.code === "GUEST_SEATS_LIMIT");
  assert.equal(await prisma.bookingRequest.count({ where: { offerId } }), before);
});

test("guest hold at the cap uses the guest hold duration", async () => {
  const startedAt = Date.now();
  const result = await book({ customerPhone: phone(), seats: GUEST_CLASS_MAX_SEATS });
  const expected = startedAt + GUEST_CLASS_HOLD_MINUTES * 60_000;
  assert.ok(Math.abs(result.holdUntil.getTime() - expected) < 5_000);
  const row = await prisma.bookingRequest.findUniqueOrThrow({ where: { id: result.bookingId } });
  assert.equal(row.seats, GUEST_CLASS_MAX_SEATS);
  assert.equal(row.userId, null);
});

test("parallel guest holds from one phone stop exactly at the hourly quota", async () => {
  const shared = phone();
  const outcomes = await Promise.allSettled(
    Array.from({ length: GUEST_CLASS_HOLDS_PER_HOUR + 3 }, (_, session) => book({ customerPhone: shared, session })),
  );
  const ok = outcomes.filter((o) => o.status === "fulfilled").length;
  assert.equal(ok, GUEST_CLASS_HOLDS_PER_HOUR);
  assert.ok(outcomes.every((o) => o.status === "fulfilled" ||
    (o.reason instanceof GuestClassHoldLimitError && o.reason.code === "GUEST_HOLDS_LIMIT")));
  assert.equal(await prisma.bookingRequest.count({ where: { offerId, customerPhone: shared } }), GUEST_CLASS_HOLDS_PER_HOUR);
});

test("a replay of the same submission returns the same hold without spending quota", async () => {
  const p = phone();
  const key = randomUUID();
  const first = await book({ customerPhone: p, idempotencyKey: key });
  const again = await book({ customerPhone: p, idempotencyKey: key });
  const third = await book({ customerPhone: p, idempotencyKey: key });
  assert.equal(again.bookingId, first.bookingId);
  assert.equal(third.bookingId, first.bookingId);
  for (let i = 1; i < GUEST_CLASS_HOLDS_PER_HOUR; i++) await book({ customerPhone: p, session: i });
  await assert.rejects(book({ customerPhone: p, session: GUEST_CLASS_HOLDS_PER_HOUR }), GuestClassHoldLimitError);
});

test("one trusted IP cannot rotate phones past the quota", async () => {
  const ip = `203.0.113.${(phoneSeq % 200) + 1}`;
  const outcomes = await Promise.allSettled(
    Array.from({ length: GUEST_CLASS_HOLDS_PER_HOUR + 2 }, () => book({ customerPhone: phone(), trustedIp: ip })),
  );
  assert.equal(outcomes.filter((o) => o.status === "fulfilled").length, GUEST_CLASS_HOLDS_PER_HOUR);
});

test("signed-in users keep the previous limits", async () => {
  const p = phone();
  const big = await book({ customerPhone: p, seats: GUEST_CLASS_MAX_SEATS + 1, userId: signedInId });
  assert.ok(big.bookingId);
  for (let i = 0; i < GUEST_CLASS_HOLDS_PER_HOUR + 1; i++) {
    await book({ customerPhone: p, userId: signedInId, session: i + 1 });
  }
});

test("seat capacity is still enforced for guests", async () => {
  const left = await prisma.offerSession.findFirstOrThrow({ where: { offerId }, select: { capacity: true } });
  const taken = await prisma.bookingRequest.aggregate({ where: { offerId, status: "NEW" }, _sum: { seats: true } });
  assert.ok((taken._sum.seats ?? 0) <= (left.capacity ?? 0));
});

/** A fresh session whose capacity equals the guest seat cap, so one guest fills it. */
async function smallOffer() {
  const id = (await prisma.offer.create({ data: {
    kind: "SERVICE", productType: "ONE_TIME_ACTIVITY", title: `Guest release ${run} ${smallOfferIds.length}`,
    placeId, status: "PUBLISHED", bookingEnabled: true, bookingMode: "USE_PUBLICATION_DATES",
    offerBooking: { create: { scheduleKind: "DATED_SESSIONS", leadTimeHours: 0, capacity: GUEST_CLASS_MAX_SEATS } },
    sessions: { create: { startAt: startsAt, endAt: endsAt, capacity: GUEST_CLASS_MAX_SEATS } },
  } })).id;
  smallOfferIds.push(id);
  return (customerPhone: string, seats = 1) => createPublicClassSlotBooking({
    offerId: id, startsAt, endsAt, customerName: "Guest Parent", seats, customerPhone, userId: null, trustedIp: null,
  });
}

test("an expired guest hold frees its seats at once and the cleanup marks it EXPIRED", async () => {
  const bookSmall = await smallOffer();
  const first = await bookSmall(phone(), GUEST_CLASS_MAX_SEATS);
  await assert.rejects(bookSmall(phone(), 1), "a full session must refuse another guest while the hold is live");

  // The hold window passes (no cron yet): correctness relies on holdUntil alone.
  await prisma.bookingRequest.update({ where: { id: first.bookingId }, data: { holdUntil: new Date(Date.now() - 60_000) } });
  const second = await bookSmall(phone(), GUEST_CLASS_MAX_SEATS);
  assert.ok(second.bookingId, "seats of an expired hold must be bookable before the cleanup runs");

  const cleaned = await expireOfferHolds(prisma);
  assert.ok(cleaned.requests >= 1);
  assert.equal((await prisma.bookingRequest.findUniqueOrThrow({ where: { id: first.bookingId } })).status, "EXPIRED");
  assert.equal(
    await prisma.bookingActivity.count({ where: { bookingId: first.bookingId, type: "REQUEST_EXPIRED" } }), 1,
    "an expired hold leaves the activity that drives the parent notification",
  );
  const held = await prisma.bookingRequest.findUniqueOrThrow({ where: { id: second.bookingId } });
  assert.deepEqual(held.responseDueAt, held.holdUntil, "business and parent see one deadline");
  assert.equal((await prisma.bookingRequest.findUniqueOrThrow({ where: { id: second.bookingId } })).status, "NEW");
});

test("a declined guest request frees its seats for the next guest", async () => {
  const bookSmall = await smallOffer();
  const first = await bookSmall(phone(), GUEST_CLASS_MAX_SEATS);
  await assert.rejects(bookSmall(phone(), 1));
  await updateBookingStatus(first.bookingId, businessId, "REJECTED", { actorId: ownerId, actorRole: "OWNER" });
  const next = await bookSmall(phone(), GUEST_CLASS_MAX_SEATS);
  assert.ok(next.bookingId);
});
