/**
 * Family Core M6: booking ↔ plan item link and the safe state for other adults.
 * Disposable local DB only:
 *   NODE_OPTIONS=--conditions=react-server tsx <this file>
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { after } from "node:test";
import { PrismaClient } from "@prisma/client";

process.env.FAMILY_CORE_READS = "1";
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL must point at a disposable test database");
if (!["127.0.0.1", "localhost"].includes(new URL(databaseUrl).hostname)) {
  throw new Error("Plan booking integration tests refuse non-local databases");
}

const db = new PrismaClient({ datasourceUrl: databaseUrl });
const run = randomUUID().slice(0, 8);
const userIds: string[] = [];
const familyIds: string[] = [];
let businessId = "";

after(async () => {
  await db.bookingRequest.deleteMany({ where: { businessId } });
  await db.planItem.deleteMany({ where: { userId: { in: userIds } } });
  await db.business.deleteMany({ where: { id: businessId } });
  await db.user.deleteMany({ where: { id: { in: userIds } } });
  await db.family.deleteMany({ where: { id: { in: familyIds } } });
  await db.$disconnect();
});

async function mkUser(label: string) {
  const id = `m6-${run}-${label}`;
  await db.user.create({ data: { id, email: `${id}@example.test`, displayName: label } });
  userIds.push(id);
  return id;
}

async function mkFamily() {
  const a = await mkUser(`a${userIds.length}`);
  const b = await mkUser(`b${userIds.length}`);
  const family = await db.family.create({ data: {} });
  familyIds.push(family.id);
  await db.familyMembership.create({ data: { familyId: family.id, userId: a, role: "OWNER" } });
  await db.familyMembership.create({ data: { familyId: family.id, userId: b, role: "ADULT" } });
  return { a, b, familyId: family.id };
}

async function ensureBusiness() {
  if (businessId) return businessId;
  const owner = await mkUser("biz");
  businessId = (await db.business.create({ data: { ownerUserId: owner, name: `m6-${run}` } })).id;
  return businessId;
}

async function mkBooking(
  userId: string,
  planItemId: string | null,
  status: "NEW" | "CONFIRMED" | "REJECTED" | "CANCELLED" | "EXPIRED" = "NEW",
) {
  return db.bookingRequest.create({
    data: {
      businessId: await ensureBusiness(),
      userId,
      planItemId,
      publicationType: "EVENT",
      customerName: "SECRET NAME",
      customerPhone: "+375291112233",
      customerComment: "SECRET COMMENT",
      requestedTime: "12:00",
      status,
    },
  });
}

test("other adult sees a safe state of a FAMILY item's booking, never contacts", async () => {
  const { getPlanBookingStates } = await import("./planBooking.service");
  const { a, b, familyId } = await mkFamily();
  const item = await db.planItem.create({ data: { userId: a, familyId, visibility: "FAMILY", date: "2026-12-05", title: "t" } });
  await mkBooking(a, item.id, "CONFIRMED");

  const mine = (await getPlanBookingStates(a, [item.id])).get(item.id);
  assert.equal(mine?.isMine, true);
  assert.equal(mine?.status, "CONFIRMED");

  const theirs = (await getPlanBookingStates(b, [item.id])).get(item.id);
  assert.equal(theirs?.isMine, false);
  assert.equal(theirs?.requestedTime, "12:00");
  assert.ok(theirs?.bookedByName, "shows who booked");
  const serialized = JSON.stringify(theirs);
  assert.ok(!serialized.includes("SECRET") && !serialized.includes("375291112233"), "no contacts leak");
});

test("PRIVATE item's booking is invisible to the other adult", async () => {
  const { getPlanBookingStates } = await import("./planBooking.service");
  const { a, b, familyId } = await mkFamily();
  const item = await db.planItem.create({ data: { userId: a, familyId, visibility: "PRIVATE", date: "2026-12-06", title: "p" } });
  await mkBooking(a, item.id);
  assert.equal((await getPlanBookingStates(b, [item.id])).size, 0);
  assert.equal((await getPlanBookingStates(a, [item.id])).size, 1);
});

test("explicit link must be visible to the booker; auto-link only when unambiguous", async () => {
  const { resolveBookingPlanItem } = await import("./planBooking.service");
  const { a, b, familyId } = await mkFamily();
  const priv = await db.planItem.create({ data: { userId: a, familyId, visibility: "PRIVATE", date: "2026-12-07", title: "p" } });
  const shared = await db.planItem.create({ data: { userId: a, familyId, visibility: "FAMILY", date: "2026-12-08", title: "s" } });

  const base = { publicationType: "EVENT", publicationId: "x", requestedDate: null };
  assert.equal((await resolveBookingPlanItem({ ...base, userId: b, planItemId: priv.id })).invalid, true, "other adult cannot link a PRIVATE item");
  assert.equal((await resolveBookingPlanItem({ ...base, userId: b, planItemId: shared.id })).planItemId, shared.id);
  assert.equal((await resolveBookingPlanItem({ ...base, userId: null, planItemId: shared.id })).invalid, true, "guest cannot link");

  const act = await db.activity.findFirst({ select: { id: true } });
  if (act) {
    const one = await db.planItem.create({ data: { userId: a, familyId, visibility: "FAMILY", date: "2026-12-09", title: "o", activityId: act.id } });
    const res = await resolveBookingPlanItem({ ...base, publicationId: act.id, userId: b, requestedDate: null });
    // Exactly one open candidate for this activity (if the fixture DB has no other plan of this family).
    assert.equal(res.planItemId, one.id);
    await mkBooking(a, one.id);
    assert.equal((await resolveBookingPlanItem({ ...base, publicationId: act.id, userId: b })).planItemId, null, "already booked");
  }
});

test("a declined request removes only the plan item it created, and only when no other request is active", async () => {
  const { lockPlanItemForBooking, releaseDeclinedBookingPlanItem } = await import("./planBooking.service");
  const { a, familyId } = await mkFamily();
  const release = (bookingId: string) => db.$transaction(async (tx) => {
    const booking = await tx.bookingRequest.findUniqueOrThrow({ where: { id: bookingId }, select: { planItemId: true } });
    if (booking.planItemId) await lockPlanItemForBooking(tx, booking.planItemId);
    return releaseDeclinedBookingPlanItem(tx, bookingId);
  });

  for (const status of ["REJECTED", "CANCELLED", "EXPIRED"] as const) {
    const created = await db.planItem.create({ data: { userId: a, familyId, date: "2026-12-05", title: status, addedByBooking: true } });
    const booking = await mkBooking(a, created.id, status);
    assert.equal(await release(booking.id), "removed", status);
    assert.equal(await db.planItem.findUnique({ where: { id: created.id } }), null, `${status}: created item leaves the plan`);
    assert.equal((await db.bookingRequest.findUniqueOrThrow({ where: { id: booking.id } })).planItemId, null, "request survives");
  }

  const saved = await db.planItem.create({ data: { userId: a, familyId, date: "2026-12-05", title: "saved" } });
  const savedBooking = await mkBooking(a, saved.id, "REJECTED");
  assert.equal(await release(savedBooking.id), "unlinked");
  assert.ok(await db.planItem.findUnique({ where: { id: saved.id } }), "a user-saved item stays");
  assert.equal((await db.bookingRequest.findUniqueOrThrow({ where: { id: savedBooking.id } })).planItemId, null);

  const shared = await db.planItem.create({ data: { userId: a, familyId, date: "2026-12-05", title: "shared", addedByBooking: true } });
  const declined = await mkBooking(a, shared.id, "REJECTED");
  await mkBooking(a, shared.id, "CONFIRMED");
  assert.equal(await release(declined.id), "kept", "another active request keeps the occurrence");
  assert.ok(await db.planItem.findUnique({ where: { id: shared.id } }));

  const replacement = await db.activity.create({ data: { ownerUserId: a, title: "Replacement", shortDesc: "Test", type: "EVENT", scheduleMode: "ALWAYS", status: "PUBLISHED" } });
  try {
    const replaced = await db.planItem.create({ data: { userId: a, familyId, date: "2026-12-05", title: "replacement", activityId: replacement.id, addedByBooking: true } });
    const oldBooking = await mkBooking(a, replaced.id, "REJECTED");
    assert.equal(await release(oldBooking.id), "unlinked");
    const preserved = await db.planItem.findUniqueOrThrow({ where: { id: replaced.id } });
    assert.equal(preserved.activityId, replacement.id);
    assert.equal(preserved.addedByBooking, false);
    assert.equal((await db.bookingRequest.findUniqueOrThrow({ where: { id: oldBooking.id } })).planItemId, null);
    await db.planItem.delete({ where: { id: replaced.id } });
  } finally {
    await db.activity.delete({ where: { id: replacement.id } });
  }

  const pending = await db.planItem.create({ data: { userId: a, familyId, date: "2026-12-05", title: "pending", addedByBooking: true } });
  const active = await mkBooking(a, pending.id, "NEW");
  assert.equal(await release(active.id), "none", "an active request never touches the plan");
  assert.ok(await db.planItem.findUnique({ where: { id: pending.id } }));

  // Two requests on one item declined at the same moment: the item must still leave the plan.
  const both = await db.planItem.create({ data: { userId: a, familyId, date: "2026-12-05", title: "both", addedByBooking: true } });
  const first = await mkBooking(a, both.id, "NEW");
  const second = await mkBooking(a, both.id, "NEW");
  // Barriers: both statuses are written before either cleanup runs, and each
  // transaction waits (up to 500 ms) for the other cleanup before committing.
  // Without the plan-item lock both cleanups read the other request as active.
  const barrier = () => { let open!: () => void; const ready = new Promise<void>((resolve) => { open = resolve; }); return { open, ready }; };
  const written = [barrier(), barrier()];
  const released = [barrier(), barrier()];
  const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
  const decline = (bookingId: string, me: 0 | 1) => db.$transaction(async (tx) => {
    const other = me === 0 ? 1 : 0;
    await tx.bookingRequest.update({ where: { id: bookingId }, data: { status: "REJECTED" } });
    written[me]!.open();
    await written[other]!.ready;
    const result = await releaseDeclinedBookingPlanItem(tx, bookingId);
    released[me]!.open();
    await Promise.race([released[other]!.ready, pause(500)]);
    return result;
  }, { timeout: 15_000 });
  const results = await Promise.all([decline(first.id, 0), decline(second.id, 1)]);
  assert.deepEqual([...results].sort(), ["kept", "removed"], "exactly one cleanup sees the other decline");
  assert.equal(await db.planItem.findUnique({ where: { id: both.id } }), null, "no empty item is left behind");
});


test("explicit event plan link must match occurrence and fills an unset start time", async () => {
  const { ensureEventBookingPlanItem } = await import("./planBooking.service");
  const { a, familyId } = await mkFamily();
  const event = await db.activity.create({ data: { ownerUserId: a, title: "Linked occurrence", shortDesc: "Test", type: "EVENT", scheduleMode: "ALWAYS", status: "PUBLISHED" } });
  const item = await db.planItem.create({ data: { userId: a, familyId, date: "2026-12-13", title: event.title, activityId: event.id } });
  const start = new Date("2026-12-13T12:00:00Z");
  const base = { userId: a, activityId: event.id, date: new Date("2026-12-13"), startsAt: start, title: event.title, coverImageUrl: null, linkedPlanItemId: item.id };
  try {
    assert.equal(await db.$transaction(tx => ensureEventBookingPlanItem(tx, { ...base, date: new Date("2026-12-10") })), null);
    assert.equal(await db.$transaction(tx => ensureEventBookingPlanItem(tx, { ...base, activityId: "another-event" })), null);
    assert.equal(await db.$transaction(tx => ensureEventBookingPlanItem(tx, base)), item.id);
    assert.equal((await db.planItem.findUniqueOrThrow({ where: { id: item.id } })).startsAt?.toISOString(), start.toISOString());
    assert.equal(await db.$transaction(tx => ensureEventBookingPlanItem(tx, { ...base, startsAt: new Date("2026-12-13T13:00:00Z") })), null);
  } finally {
    await db.planItem.delete({ where: { id: item.id } });
    await db.activity.delete({ where: { id: event.id } });
  }
});
