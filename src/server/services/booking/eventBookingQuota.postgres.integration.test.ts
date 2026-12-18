import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { PrismaClient, type BookingMode, type ContentStatus } from "@prisma/client";
import { updateActivity } from "@/server/services/activity.service";
import { searchIndexer } from "@/lib/prisma";
import { getLocalDateKey, localWallClockToUtc } from "@/lib/date/localDateKey";
import {
  assertEventBookingQuotaAfterMutation,
  captureEventBookingQuotaState,
  EventBookingQuotaError,
  getEventBookingQuotaInfo,
} from "./eventBookingQuota.service";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl || !["localhost", "127.0.0.1"].includes(new URL(databaseUrl).hostname)) {
  throw new Error("Event booking quota tests require disposable localhost PostgreSQL");
}

test("event booking quota is atomic, tenant-scoped, subscription-aware and preserves existing events", async () => {
  const db = new PrismaClient();
  const priorFlag = process.env.ENABLE_EVENT_BOOKING_QUOTA;
  const suffix = randomUUID();
  const ownerIds: string[] = [];
  const businessIds: string[] = [];
  const planIds: string[] = [];
  const future = new Date(Date.now() + 3 * 86_400_000);
  const past = new Date(Date.now() - 3 * 86_400_000);

  async function business(name: string) {
    const owner = await db.user.create({ data: { email: `${name}-${suffix}@example.test` } });
    ownerIds.push(owner.id);
    const row = await db.business.create({ data: { ownerUserId: owner.id, name } });
    businessIds.push(row.id);
    return { id: row.id, ownerId: owner.id };
  }

  async function event(org: Awaited<ReturnType<typeof business>>, mode: BookingMode | null,
    startsAt = future, status: ContentStatus = "DRAFT") {
    return db.activity.create({ data: {
      businessId: org.id, ownerUserId: org.ownerId,
      title: "Quota integration event", shortDesc: "Test", type: "EVENT", scheduleMode: "MULTI_DATE",
      status, bookingEnabled: mode !== null, bookingMode: mode,
      sessions: { create: [{ startsAt }, { startsAt: new Date(startsAt.getTime() + 60_000) }] },
    } });
  }

  async function activate(id: string) {
    return db.$transaction(async (tx) => {
      const before = await captureEventBookingQuotaState(tx, id);
      await tx.activity.update({ where: { id }, data: { status: "PENDING" } });
      await assertEventBookingQuotaAfterMutation(tx, id, before);
    });
  }

  async function changeMode(id: string, mode: BookingMode) {
    return db.$transaction(async (tx) => {
      const before = await captureEventBookingQuotaState(tx, id);
      await tx.activity.update({ where: { id }, data: { bookingMode: mode, bookingEnabled: true } });
      await assertEventBookingQuotaAfterMutation(tx, id, before);
    });
  }

  try {
    process.env.ENABLE_EVENT_BOOKING_QUOTA = "true";
    const org = await business("quota-org");
    const another = await business("quota-other");
    const first = await event(org, "USE_PUBLICATION_SLOTS");
    const second = await event(org, "USE_PUBLICATION_DATES");
    const ordinary = await event(org, "REQUEST_ONLY");
    const external = await event(org, null);
    const otherEvent = await event(another, "USE_PUBLICATION_SLOTS");
    assert.equal(await getEventBookingQuotaInfo(db, org.id), "available");

    // Competing submissions reserve the same one-event allowance.
    const results = await Promise.allSettled([activate(first.id), activate(second.id)]);
    assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
    const rejected = results.find((result) => result.status === "rejected");
    assert.ok(rejected?.status === "rejected" && rejected.reason instanceof EventBookingQuotaError);
    const rows = await db.activity.findMany({
      where: { id: { in: [first.id, second.id] } },
      select: { id: true, status: true },
    });
    const winner = rows.find((row) => row.status === "PENDING")!;
    const loser = rows.find((row) => row.status === "DRAFT")!;
    assert.ok(winner && loser, "denied publication rolled back");
    assert.equal(await getEventBookingQuotaInfo(db, org.id, winner.id), "existing");
    assert.equal(await getEventBookingQuotaInfo(db, org.id, loser.id), "used");
    await activate(winner.id);
    await activate(ordinary.id);
    await activate(external.id);
    await activate(otherEvent.id);
    await assert.rejects(changeMode(ordinary.id, "USE_PUBLICATION_SLOTS"), EventBookingQuotaError);
    assert.equal((await db.activity.findUniqueOrThrow({ where: { id: ordinary.id } })).bookingMode, "REQUEST_ONLY");

    // Finished events free the allowance, with no deletion or mutation of bookings.
    await db.activitySession.updateMany({ where: { activityId: winner.id }, data: { startsAt: past } });
    await activate(loser.id);
    await searchIndexer.upsertActivity(winner.id);
    const searchKey = { entityType_entityId: { entityType: "activity" as const, entityId: winner.id } };
    const beforeIndex = await db.searchDocument.findUniqueOrThrow({ where: searchKey });
    await assert.rejects(updateActivity(winner.id, { sessions: [future], title: "Rejected edit" }), EventBookingQuotaError);
    await searchIndexer.drain();
    assert.equal((await db.searchDocument.findUniqueOrThrow({ where: searchKey })).title, beforeIndex.title);
    assert.equal((await db.activity.findUniqueOrThrow({ where: { id: winner.id } })).title, beforeIndex.title);
    assert.equal(await db.activitySession.count({ where: { activityId: winner.id, startsAt: past } }), 2);
    await db.activity.update({ where: { id: loser.id }, data: { status: "ARCHIVED" } });
    // Successful session + searchable text update must index the committed row.
    await updateActivity(winner.id, { sessions: [future], title: "Committed quota edit", description: "Committed quota description" });
    const updatedIndex = await db.searchDocument.findUniqueOrThrow({ where: searchKey });
    assert.equal(updatedIndex.title, "Committed quota edit");
    assert.match(updatedIndex.searchText, /Committed quota description/i);
    await db.activity.update({ where: { id: winner.id }, data: { status: "ARCHIVED" } });
    const dateToday = localWallClockToUtc(getLocalDateKey(), "00:00");
    const today = await event(org, "USE_PUBLICATION_DATES", dateToday);
    await activate(today.id);
    assert.equal(await getEventBookingQuotaInfo(db, org.id), "used", "date-only events reserve today's allowance");
    await db.activity.update({ where: { id: today.id }, data: { status: "ARCHIVED" } });

    // A date-only booking calendar can have a future configured date even
    // when the publication's materialized sessions are all in the past.
    const calendarOnly = await event(org, "USE_PUBLICATION_DATES", past);
    await db.activity.update({
      where: { id: calendarOnly.id },
      data: { scheduleJson: { participationMode: "simple-booking", simpleBookingDate: getLocalDateKey(future) } },
    });
    await activate(calendarOnly.id);
    assert.equal(await getEventBookingQuotaInfo(db, org.id, calendarOnly.id), "existing");
    const competing = await event(org, "USE_PUBLICATION_SLOTS");
    await assert.rejects(activate(competing.id), EventBookingQuotaError);
    await db.activity.update({ where: { id: calendarOnly.id }, data: { status: "ARCHIVED" } });

    // A real paid entitlement removes the limit; an expired period does not.
    const account = await db.billingAccount.create({ data: { businessId: org.id } });
    let plan = await db.plan.findUnique({ where: { code: "business_pro" } });
    if (!plan) {
      plan = await db.plan.create({ data: { code: "business_pro", name: "Test Business Pro", price: 59 } });
      planIds.push(plan.id);
    }
    const subscription = await db.subscription.create({ data: {
      billingAccountId: account.id, planId: plan.id, status: "ACTIVE",
      currentPeriodStart: past, currentPeriodEnd: future,
    } });
    assert.equal(await getEventBookingQuotaInfo(db, org.id), "unlimited");
    const paidOne = await event(org, "USE_PUBLICATION_SLOTS");
    const paidTwo = await event(org, "USE_PUBLICATION_SLOTS");
    await Promise.all([activate(paidOne.id), activate(paidTwo.id)]);
    await db.subscription.update({ where: { id: subscription.id }, data: { currentPeriodEnd: past } });
    assert.equal(await getEventBookingQuotaInfo(db, org.id), "used");
    await activate(paidOne.id);
    const newEvent = await event(org, "USE_PUBLICATION_SLOTS");
    await assert.rejects(activate(newEvent.id), EventBookingQuotaError);

    // Explicit rollout switch never silently blocks existing production behavior.
    process.env.ENABLE_EVENT_BOOKING_QUOTA = "false";
    assert.equal(await getEventBookingQuotaInfo(db, org.id), null);
    await activate(newEvent.id);
  } finally {
    if (priorFlag === undefined) delete process.env.ENABLE_EVENT_BOOKING_QUOTA;
    else process.env.ENABLE_EVENT_BOOKING_QUOTA = priorFlag;
    await searchIndexer.drain();
    const activities = await db.activity.findMany({ where: { businessId: { in: businessIds } }, select: { id: true } });
    await db.searchDocument.deleteMany({ where: { entityType: "activity", entityId: { in: activities.map((row) => row.id) } } });
    await db.activity.deleteMany({ where: { businessId: { in: businessIds } } });
    await db.business.deleteMany({ where: { id: { in: businessIds } } });
    await db.user.deleteMany({ where: { id: { in: ownerIds } } });
    await db.plan.deleteMany({ where: { id: { in: planIds } } });
    await db.$disconnect();
  }
});
