import { getBusinessBookingDecisionAvailability } from "@/server/services/booking/bookingDecisionAvailability.service";
import { updateBookingStatus, getBusinessBookingById } from "@/server/services/booking/bookingQuery.service";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { PrismaClient } from "@prisma/client";
import { projectCampSessions } from "./campSessionProjection";
import { expireOfferHolds } from "./expireOfferHolds";
import { loadSlotSnapshot } from "./getSlots";
import { reserveSlot, SlotReservationError } from "./reserveSlot";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl || !["127.0.0.1", "localhost"].includes(new URL(databaseUrl).hostname)) {
  throw new Error("reserveSlot integration tests require a disposable localhost PostgreSQL DATABASE_URL");
}
const db = new PrismaClient({ datasourceUrl: databaseUrl });
const run = randomUUID().slice(0, 8);
const nextTuesday = (() => {
  const today = new Date();
  let days = (2 - today.getUTCDay() + 7) % 7;
  if (days < 2) days += 7;
  return new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + days, 7));
})();
const nextTuesdayEnd = new Date(nextTuesday.getTime() + 60 * 60_000);
const ownerId = `slot-owner-${run}`;
let businessId = "";
let placeId = "";
const offerIds: string[] = [];
const unitIds: string[] = [];

after(async () => {
  if (offerIds.length) await db.bookingRequest.deleteMany({ where: { offerId: { in: offerIds } } });
  if (offerIds.length) await db.offer.deleteMany({ where: { id: { in: offerIds } } });
  if (unitIds.length) await db.bookingUnit.deleteMany({ where: { id: { in: unitIds } } });
  if (placeId) await db.place.delete({ where: { id: placeId } });
  if (businessId) await db.business.delete({ where: { id: businessId } });
  await db.user.deleteMany({ where: { id: ownerId } });
  await db.$disconnect();
});

async function fixture() {
  if (businessId) return;
  await db.user.create({ data: { id: ownerId, email: `${ownerId}@example.test` } });
  businessId = (await db.business.create({ data: { name: `slot-${run}`, ownerUserId: ownerId } })).id;
  placeId = (await db.place.create({ data: {
    title: `Slot place ${run}`, shortDesc: "Test place", createdByUserId: ownerId,
    ownerBusinessId: businessId, activityTypes: [], ageTags: [], visitFormats: [],
  } })).id;
}

async function groupOffer() {
  await fixture();
  const startAt = nextTuesday;
  const endAt = nextTuesdayEnd;
  const offer = await db.offer.create({ data: {
    kind: "SERVICE", productType: "ONE_TIME_ACTIVITY", title: `Group ${run}`,
    placeId, status: "PUBLISHED", bookingEnabled: true, bookingMode: "USE_PUBLICATION_DATES",
    offerBooking: { create: { scheduleKind: "DATED_SESSIONS", leadTimeHours: 0, capacity: 1 } },
    sessions: { create: { startAt, endAt, capacity: 1 } },
  } });
  offerIds.push(offer.id);
  return { offerId: offer.id, startAt, endAt };
}

async function resourceOffer(unitId: string) {
  const offer = await db.offer.create({ data: {
    kind: "SERVICE", productType: "PARTY_SERVICE", title: `Party ${run}`,
    placeId, status: "PUBLISHED", bookingEnabled: true, bookingMode: "USE_PUBLICATION_SLOTS",
    offerBooking: { create: { scheduleKind: "ON_REQUEST_WINDOWS", durationMin: 60, leadTimeHours: 0 } },
  } });
  offerIds.push(offer.id);
  await db.bookingUnitOffer.create({ data: { bookingUnitId: unitId, offerId: offer.id } });
  return offer.id;
}

const contact = { customerName: "Test Parent", customerPhone: "+375291112233" };

test("two concurrent group reservations cannot take the final seat", async () => {
  const { offerId, startAt, endAt } = await groupOffer();
  const input = { offerId, startsAt: startAt, endsAt: endAt, ...contact };
  const other = { ...input, customerPhone: "+375291110009" };
  const outcomes = await Promise.allSettled([reserveSlot(input), reserveSlot(other)]);
  assert.equal(outcomes.filter((item) => item.status === "fulfilled").length, 1);
  const failure = outcomes.find((item) => item.status === "rejected");
  assert.ok(failure && failure.status === "rejected");
  assert.ok(failure.reason instanceof SlotReservationError);
  assert.equal(failure.reason.code, "SLOT_UNAVAILABLE");
  assert.equal(await db.bookingRequest.count({ where: { offerId, status: "NEW" } }), 1);
});

test("class reservation holds the seat for two hours, never past class start", async () => {
  const { offerId, startAt, endAt } = await groupOffer();
  const before = Date.now();
  const result = await reserveSlot({ offerId, startsAt: startAt, endsAt: endAt, holdMinutes: 120, ...contact });
  const expected = Math.min(before + 120 * 60_000, startAt.getTime());
  assert.ok(result.holdUntil.getTime() >= expected - 2_000);
  assert.ok(result.holdUntil.getTime() <= expected + 2_000);
  const saved = await db.bookingRequest.findUniqueOrThrow({ where: { id: result.bookingId } });
  assert.equal(saved.holdUntil?.getTime(), result.holdUntil.getTime());
  assert.equal(result.requestNumber, saved.requestNumber);
  assert.ok(result.requestNumber >= 100001);
  // The cabinet counts class seats as children and shows the chosen class time.
  assert.deepEqual([saved.adultsCount, saved.childrenCount], [0, 1]);
  const { getBusinessBookingById } = await import("@/server/services/booking/bookingQuery.service");
  const item = await getBusinessBookingById(result.bookingId, saved.businessId);
  assert.equal(item?.session?.startsAt, startAt.toISOString());
});

test("expired resource hold is released before a new reservation", async () => {
  await fixture();
  const unit = await db.bookingUnit.create({ data: {
    businessId, placeId, name: `Room ${run}`, timezone: "Europe/Minsk", stepMinutes: 15,
    rules: { create: { weekday: 2, startMinutes: 600, endMinutes: 720 } },
  } });
  unitIds.push(unit.id);
  const offerId = await resourceOffer(unit.id);
  const startAt = nextTuesday;
  const endAt = nextTuesdayEnd;
  const old = await db.bookingRequest.create({ data: {
    businessId, publicationType: "OFFER", offerId, customerName: "Old", customerPhone: contact.customerPhone,
    startsAt: startAt, endsAt: endAt, holdUntil: new Date(Date.now() - 86_400_000),
  } });
  const expired = await db.bookingAllocation.create({ data: {
    bookingUnitId: unit.id, bookingRequestId: old.id, blockStart: startAt, blockEnd: endAt,
    status: "HELD", expiresAt: new Date(Date.now() - 86_400_000),
  } });
  const result = await reserveSlot({ offerId, startsAt: startAt, endsAt: endAt, unitId: unit.id, ...contact });
  assert.ok(result.bookingId);
  assert.equal((await db.bookingAllocation.findUniqueOrThrow({ where: { id: expired.id } })).status, "EXPIRED");
  assert.equal(await db.bookingAllocation.count({ where: { bookingUnitId: unit.id, status: "HELD" } }), 1);
  const cleanup = await expireOfferHolds(db);
  assert.equal(cleanup.requests, 1);
  assert.equal((await db.bookingRequest.findUniqueOrThrow({ where: { id: old.id } })).status, "EXPIRED");
  assert.equal((await db.bookingRequest.findUniqueOrThrow({ where: { id: result.bookingId } })).status, "NEW");
});

test("existing party allocation and offer reservation share the exclusion constraint", async () => {
  await fixture();
  const unit = await db.bookingUnit.create({ data: {
    businessId, placeId, name: `Party room ${run}`, timezone: "Europe/Minsk", stepMinutes: 15,
    rules: { create: { weekday: 2, startMinutes: 600, endMinutes: 720 } },
  } });
  unitIds.push(unit.id);
  const offerId = await resourceOffer(unit.id);
  const startAt = nextTuesday;
  const endAt = nextTuesdayEnd;
  const partyRequest = await db.bookingRequest.create({ data: {
    businessId, publicationType: "OFFER", offerId, kind: "PARTY", status: "CONFIRMED",
  } });
  await db.bookingAllocation.create({ data: {
    bookingUnitId: unit.id, bookingRequestId: partyRequest.id,
    blockStart: startAt, blockEnd: endAt, status: "CONFIRMED",
  } });
  await assert.rejects(
    reserveSlot({ offerId, startsAt: startAt, endsAt: endAt, unitId: unit.id, ...contact }),
    (error: unknown) => error instanceof SlotReservationError && error.code === "SLOT_UNAVAILABLE",
  );
});

test("two offers sharing one unit cannot reserve the same time concurrently", async () => {
  await fixture();
  const unit = await db.bookingUnit.create({ data: {
    businessId, placeId, name: `Shared room ${run}`, timezone: "Europe/Minsk", stepMinutes: 15,
    rules: { create: { weekday: 2, startMinutes: 600, endMinutes: 720 } },
  } });
  unitIds.push(unit.id);
  const [firstOfferId, secondOfferId] = await Promise.all([resourceOffer(unit.id), resourceOffer(unit.id)]);
  const startsAt = nextTuesday;
  const endsAt = nextTuesdayEnd;
  const results = await Promise.allSettled([
    reserveSlot({ offerId: firstOfferId, startsAt, endsAt, unitId: unit.id, ...contact }),
    reserveSlot({ offerId: secondOfferId, startsAt, endsAt, unitId: unit.id, ...contact }),
  ]);
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  const rejected = results.find((result) => result.status === "rejected");
  assert.ok(rejected && rejected.status === "rejected");
  assert.ok(rejected.reason instanceof SlotReservationError);
  assert.equal(rejected.reason.code, "SLOT_UNAVAILABLE");
  assert.equal(await db.bookingAllocation.count({ where: { bookingUnitId: unit.id, status: "HELD" } }), 1);
});

test("camp projection preserves booked OfferSession identity across edits", async () => {
  await fixture();
  const offer = await db.offer.create({ data: {
    kind: "SERVICE", productType: "CAMP", title: `Camp ${run}`, placeId,
    status: "PUBLISHED", bookingEnabled: true, bookingMode: "USE_PUBLICATION_DATES",
    campPlacesCount: 8, offerBooking: { create: { scheduleKind: "SHIFTS" } },
  } });
  offerIds.push(offer.id);
  const shift = [{ dateFrom: "2030-07-01", dateTo: "2030-07-07" }];
  await projectCampSessions(db, offer.id, shift);
  const original = await db.offerSession.findFirstOrThrow({ where: { offerId: offer.id } });
  const snapshot = await loadSlotSnapshot({ offerId: offer.id, from: original.startAt, to: original.endAt });
  assert.equal(snapshot?.capacity, 8);
  await db.bookingRequest.create({ data: {
    businessId, publicationType: "OFFER", offerId: offer.id, offerSessionId: original.id,
    customerName: "Parent", customerPhone: contact.customerPhone,
  } });
  await projectCampSessions(db, offer.id, shift);
  const updated = await db.offerSession.findFirstOrThrow({ where: { offerId: offer.id } });
  assert.equal(updated.id, original.id);
  await projectCampSessions(db, offer.id, []);
  const cancelled = await db.offerSession.findUniqueOrThrow({ where: { id: original.id } });
  assert.equal(cancelled.isCancelled, true);
  assert.equal(await db.bookingRequest.count({ where: { offerSessionId: original.id } }), 1);
});


test("manual calendar block racing a standard reservation cannot both claim the unit", async () => {
  await fixture();
  const unit = await db.bookingUnit.create({ data: {
    businessId, placeId, name: `Raced room ${run}`, timezone: "Europe/Minsk", stepMinutes: 15,
    rules: { create: { weekday: 2, startMinutes: 600, endMinutes: 720 } },
  } });
  unitIds.push(unit.id);
  const offerId = await resourceOffer(unit.id);
  let signalLocked!: () => void;
  let allowBlock!: () => void;
  const locked = new Promise<void>((resolve) => { signalLocked = resolve; });
  const release = new Promise<void>((resolve) => { allowBlock = resolve; });

  // Mirrors the live business block endpoint: it locks BookingUnit before
  // recording an unavailable window. The booking must wait then recheck.
  const manuallyBlocking = db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "BookingUnit" WHERE "id" = ${unit.id} FOR UPDATE`;
    signalLocked();
    await release;
    await tx.calendarBlock.create({ data: {
      bookingUnitId: unit.id, blockStart: nextTuesday, blockEnd: nextTuesdayEnd, source: "MANUAL",
    } });
  }, { timeout: 30_000 });

  await locked;
  const reserving = reserveSlot({
    offerId, startsAt: nextTuesday, endsAt: nextTuesdayEnd, unitId: unit.id, ...contact,
  });
  // Give reservation time to read its unlocked preview before the manual
  // block commits. Correctness does not depend on this delay.
  await new Promise((resolve) => setTimeout(resolve, 75));
  allowBlock();
  await manuallyBlocking;
  await assert.rejects(reserving,
    (error: unknown) => error instanceof SlotReservationError && error.code === "SLOT_UNAVAILABLE");
  assert.equal(await db.calendarBlock.count({ where: { bookingUnitId: unit.id } }), 1);
  assert.equal(await db.bookingAllocation.count({ where: { bookingUnitId: unit.id, status: "HELD" } }), 0);
});


test("group decision excludes its own hold and confirmation serializes repeated requests", async () => {
  const { offerId, startAt, endAt } = await groupOffer();
  const booking = await reserveSlot({ offerId, startsAt: startAt, endsAt: endAt, ...contact });
  const decision = await getBusinessBookingDecisionAvailability(db, booking.bookingId, businessId);
  assert.equal(decision?.canConfirm, true, JSON.stringify(decision));
  assert.equal(decision.capacity, 1);
  assert.equal(decision.requested, 1);
  assert.equal(decision.occupied, 1);
  assert.equal(decision.remaining, 0, "The request owns the held final seat");
  const outcomes = await Promise.allSettled([
    updateBookingStatus(booking.bookingId, businessId, "CONFIRMED"),
    updateBookingStatus(booking.bookingId, businessId, "CONFIRMED"),
  ]);
  assert.equal(outcomes.filter((r) => r.status === "fulfilled").length, 1);
  await updateBookingStatus(booking.bookingId, businessId, "CANCELLED", {
    actorId: ownerId, actorRole: "BUSINESS", reason: "Мероприятие отменено",
  });
  const detail = await getBusinessBookingById(booking.bookingId, businessId);
  assert.equal(detail?.cancellationActor, "BUSINESS");
  assert.equal(detail?.rejectionReason, "Мероприятие отменено");
});

test("group decision and transactional confirmation reject reduced capacity", async () => {
  const { offerId, startAt, endAt } = await groupOffer();
  const booking = await reserveSlot({ offerId, startsAt: startAt, endsAt: endAt, ...contact });
  await db.offerSession.updateMany({ where: { offerId }, data: { capacity: 0 } });
  const preview = await getBusinessBookingDecisionAvailability(db, booking.bookingId, businessId);
  assert.equal(preview?.canConfirm, false);
  assert.equal(preview?.capacity, 0);
  assert.equal(preview?.occupied, 1);
  assert.equal(preview?.requested, 1);
  assert.equal(preview?.remaining, 0);
  await assert.rejects(updateBookingStatus(booking.bookingId, businessId, "CONFIRMED"));
  assert.equal((await db.bookingRequest.findUniqueOrThrow({ where: { id: booking.bookingId } })).status, "NEW");
});


test("legacy session references resolve exact times and unheld confirmations serialize", async () => {
  const { offerId, startAt, endAt } = await groupOffer();
  const first = await reserveSlot({ offerId, startsAt: startAt, endsAt: endAt, ...contact });
  await db.bookingRequest.update({ where: { id: first.bookingId }, data: { startsAt: null, endsAt: null } });
  assert.equal((await getBusinessBookingDecisionAvailability(db, first.bookingId, businessId))?.canConfirm, true);
  await updateBookingStatus(first.bookingId, businessId, "REJECTED");
  const makeLegacy = () => db.bookingRequest.create({ data: {
    businessId, publicationType: "OFFER", offerId, startsAt: startAt, endsAt: endAt, seats: 1,
    status: "NEW", holdUntil: null, ...contact,
  } });
  const [left, right] = await Promise.all([makeLegacy(), makeLegacy()]);
  const results = await Promise.allSettled([
    updateBookingStatus(left.id, businessId, "CONFIRMED"),
    updateBookingStatus(right.id, businessId, "CONFIRMED"),
  ]);
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  assert.equal(await db.bookingRequest.count({ where: { offerId, status: "CONFIRMED" } }), 1);
});

test("a structured legacy request without a resolvable window fails closed", async () => {
  const { offerId } = await groupOffer();
  const row = await db.bookingRequest.create({ data: {
    businessId, publicationType: "OFFER", offerId, status: "NEW", ...contact,
  } });
  assert.equal((await getBusinessBookingDecisionAvailability(db, row.id, businessId))?.canConfirm, false);
  await assert.rejects(updateBookingStatus(row.id, businessId, "CONFIRMED"));
});

test("a withdrawn class group cannot be confirmed through an old request", async () => {
  const { offerId, startAt, endAt } = await groupOffer();
  const result = await reserveSlot({ offerId, startsAt: startAt, endsAt: endAt, ...contact });
  await db.bookingRequest.update({ where: { id: result.bookingId }, data: { classGroupId: "withdrawn-group" } });
  assert.equal((await getBusinessBookingDecisionAvailability(db, result.bookingId, businessId))?.canConfirm, false);
  await assert.rejects(updateBookingStatus(result.bookingId, businessId, "CONFIRMED"));
});

test("the same child or phone cannot enrol twice into one class session", async () => {
  const { offerId, startAt, endAt } = await groupOffer();
  await db.offerSession.updateMany({ where: { offerId }, data: { capacity: 5 } });
  await db.offerBooking.updateMany({ where: { offerId }, data: { capacity: 5 } });
  const enrol = (childName: string | null, customerPhone = "+375291110000") => reserveSlot({
    offerId, startsAt: startAt, endsAt: endAt, seats: 1,
    customerName: "Parent", customerPhone, childName,
  });
  const isDuplicate = (error: unknown) =>
    error instanceof SlotReservationError && error.code === "DUPLICATE_REQUEST";
  const parallel = await Promise.allSettled([enrol("Аня"), enrol("Аня")]);
  assert.equal(parallel.filter((r) => r.status === "fulfilled").length, 1);
  assert.ok(isDuplicate((parallel.find((r) => r.status === "rejected") as PromiseRejectedResult).reason));
  await enrol("Петя");
  await enrol("Аня", "+375291110001");
  // The same number typed differently is still the same parent.
  await assert.rejects(enrol("Аня", "+375 (29) 111-00-01"), isDuplicate);
  // A cancelled request no longer blocks a new one.
  await db.bookingRequest.updateMany({ where: { offerId, childName: "Петя" }, data: { status: "CANCELLED" } });
  await enrol("Петя");
});
