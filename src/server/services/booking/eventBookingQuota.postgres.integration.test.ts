import { getPlanBookingStates } from "@/server/family/planBooking.service";
import { getParentBookings } from "./parentBookings.service";
import { answerSessionTransfer } from "../events/eventSessionConsent.service";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { PrismaClient, type BookingMode, type ContentStatus } from "@prisma/client";
import { updateActivity } from "@/server/services/activity.service";
import { listEventSessionChangeRecipients } from "@/server/services/events/eventSessionChangeRecipients";
import { executeEventSessionChange, EventSessionChangeError } from "@/server/services/events/eventSessionChange.service";
import { processEventSessionNoticePage, runEventSessionChangeNotices } from "@/server/services/events/eventSessionChangeNotices.service";
import { replaceActivitySessionsFromScheduleJson } from "@/lib/business/syncEventActivitySessions";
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


test("session change recipients are occurrence-scoped, family-ACL-safe and bounded", async () => {
  const db = new PrismaClient();
  const suffix = randomUUID();
  const users: string[] = [];
  let businessId: string | undefined;
  let activityId: string | undefined;
  let familyId: string | undefined;
  async function user(label: string) {
    const row = await db.user.create({ data: { email: `${label}-recipient-${suffix}@example.test` } });
    users.push(row.id);
    return row.id;
  }
  try {
    const owner = await user("owner");
    const a = await user("a");
    const b = await user("b");
    const departed = await user("departed");
    const other = await user("other");
    const booked = await user("booked");
    const business = await db.business.create({ data: { ownerUserId: owner, name: "Synthetic session recipient test" } });
    businessId = business.id;
    const family = await db.family.create({ data: {} });
    familyId = family.id;
    await db.familyMembership.createMany({ data: [
      { userId: a, familyId, role: "OWNER" },
      { userId: b, familyId, role: "ADULT" },
      { userId: departed, familyId, role: "ADULT", leftAt: new Date() },
    ] });
    const date = getLocalDateKey(new Date(Date.now() + 7 * 86400_000));
    const startsAt = localWallClockToUtc(date, "12:00");
    const later = localWallClockToUtc(date, "15:00");
    const activity = await db.activity.create({ data: {
      ownerUserId: owner, businessId, title: "Synthetic event", shortDesc: "Test",
      type: "EVENT", scheduleMode: "MULTI_DATE",
    } });
    activityId = activity.id;
    const session = await db.activitySession.create({ data: { activityId, startsAt } });
    const second = await db.activitySession.create({ data: { activityId, startsAt: later } });
    const shared = await db.planItem.create({ data: { activityId, userId: a, familyId, date, startsAt, visibility: "FAMILY" } });
    await db.planItem.createMany({ data: [
      { activityId, userId: a, familyId, date, startsAt, visibility: "PRIVATE" },
      { activityId, userId: departed, familyId, date, startsAt, visibility: "PRIVATE" },
      { activityId, userId: other, date, startsAt: later },
      { activityId, userId: other, date, startsAt, status: "CANCELLED" },
      { activityId, userId: other, date, startsAt, timeType: "SUGGESTED" },
      { activityId, userId: other, date, startsAt: null },
    ] });
    const booking = { businessId, activityId, publicationType: "EVENT" as const,
      customerName: "Synthetic", customerPhone: "+375291112233", adultsCount: 1, childrenCount: 0 };
    await db.bookingRequest.createMany({ data: [
      { ...booking, selectedSessionId: session.id, userId: booked, status: "CONFIRMED" },
      { ...booking, selectedSessionId: session.id, userId: a, status: "NEW" },
      { ...booking, selectedSessionId: session.id, userId: null, status: "NEW" },
      { ...booking, selectedSessionId: session.id, userId: other, status: "CANCELLED" },
      { ...booking, selectedSessionId: second.id, userId: other, status: "CONFIRMED" },
    ] });
    const input = { businessId, activityId, sessionId: session.id, familyReads: true };
    const plan = () => listEventSessionChangeRecipients(db, { ...input, source: "plan" });
    const bookedPage = () => listEventSessionChangeRecipients(db, { ...input, source: "booking" });
    assert.deepEqual((await plan()).userIds.sort(), [a, b].sort());
    assert.deepEqual((await bookedPage()).userIds.sort(), [booked, a].sort());
    assert.equal((await bookedPage()).unreachableBookings, 1);
    assert.deepEqual((await listEventSessionChangeRecipients(db, { ...input, businessId: "foreign-business", source: "booking" })).userIds, []);
    assert.deepEqual((await listEventSessionChangeRecipients(db, { ...input, businessId: "foreign-business", source: "plan" })).userIds, []);
    await db.familyMembership.updateMany({ where: { userId: b, familyId }, data: { leftAt: new Date() } });
    assert.deepEqual((await plan()).userIds, [a]);
    await db.planItem.update({ where: { id: shared.id }, data: { visibility: "PRIVATE" } });
    assert.deepEqual((await plan()).userIds, [a]);
    const alias = await db.activitySession.create({ data: { activityId, startsAt } });
    assert.deepEqual((await plan()).userIds, [], "a remaining same-time session makes unlinked plans ambiguous");
    assert.deepEqual((await bookedPage()).userIds.sort(), [booked, a].sort(), "exact booking IDs are not ambiguous");
    await db.activitySession.update({ where: { id: alias.id }, data: { withdrawnAt: new Date() } });
    assert.deepEqual((await plan()).userIds, [a]);
    // Page size is fixed, cursor is monotonic, no recipient is silently lost.
    await db.planItem.createMany({ data: Array.from({ length: 205 }, () => ({
      activityId, userId: a, familyId, date, startsAt, visibility: "PRIVATE" as const,
    })) });
    const first = await plan();
    assert.ok(first.nextCursor);
    const next = await listEventSessionChangeRecipients(db, { ...input, source: "plan", afterId: first.nextCursor! });
    assert.deepEqual(next.userIds, [a]);
    assert.equal(next.nextCursor, null);
  } finally {
    if (activityId) {
      await db.bookingRequest.deleteMany({ where: { activityId } });
      await db.planItem.deleteMany({ where: { activityId } });
      await db.activity.deleteMany({ where: { id: activityId } });
    }
    if (familyId) await db.family.deleteMany({ where: { id: familyId } });
    if (businessId) await db.business.deleteMany({ where: { id: businessId } });
    await db.user.deleteMany({ where: { id: { in: users } } });
    await db.$disconnect();
  }
});


test("explicit session change commits exact schedule and journal atomically, rejects replay conflicts", async () => {
  const db = new PrismaClient();
  const users: string[] = [];
  let businessId: string | undefined;
  let activityId: string | undefined;
  let transferFamilyId: string | undefined;
  const previousReads = process.env.FAMILY_CORE_READS;
  try {
    const suffix = randomUUID();
    for (const name of ["operator", "customer", "outsider"]) {
      users.push((await db.user.create({ data: { email: `${name}-change-${suffix}@example.test` } })).id);
    }
    const [actorUserId, customer, outsider] = users as [string, string, string];
    const business = await db.business.create({ data: { ownerUserId: actorUserId, name: "Synthetic session change" } });
    businessId = business.id;
    await db.businessMember.create({ data: { userId: actorUserId, businessId, role: "OWNER" } });
    const date = getLocalDateKey(new Date(Date.now() + 8 * 86400_000));
    const at = (time: string) => localWallClockToUtc(date, time);
    const schedule = (...times: string[]) => ({ durationMinutes: 60, participationMode: "time-slots",
      ctaStepDraft: { actionChoice: "REQUEST", requestMode: "CALENDAR", calendarMode: "DATE_AND_TIME",
        instructions: "Keep me", calendarDays: [{ date, id: "day", capacity: null, slots: times.map(startTime => ({
          startTime, endTime: (Number(startTime.slice(0, 2)) + 1) + ":00", capacity: 1,
        })) }] },
      timeSlots: { dates: [{ isoDate: date, slots: times.map(startTime => ({
        startTime, endTime: (Number(startTime.slice(0, 2)) + 1) + ":00", capacity: 1,
      })) }] },
      scheduleItems: times.map(startTime => ({ date, startTime, endTime: (Number(startTime.slice(0, 2)) + 1) + ":00" })) });
    const activity = await db.activity.create({ data: {
      ownerUserId: actorUserId, businessId, title: "Synthetic change", shortDesc: "Test", type: "EVENT",
      status: "PUBLISHED", scheduleMode: "MULTI_DATE", scheduleJson: schedule("12:00", "15:00"),
      bookingEnabled: true, bookingMode: "USE_PUBLICATION_SLOTS",
    } });
    activityId = activity.id;
    await replaceActivitySessionsFromScheduleJson({ prisma: db, activityId, scheduleJson: schedule("12:00", "15:00") });
    const original = await db.activitySession.findFirstOrThrow({ where: { activityId, startsAt: at("12:00") } });
    const other = await db.activitySession.findFirstOrThrow({ where: { activityId, startsAt: at("15:00") } });
    const plan = await db.planItem.create({ data: { userId: customer, activityId, date, startsAt: original.startsAt } });
    await db.bookingRequest.createMany({ data: [
      { businessId, activityId, selectedSessionId: original.id, userId: customer, publicationType: "EVENT", planItemId: plan.id,
        status: "NEW", responseDueAt: new Date(Date.now() + 3600000), customerName: "Synthetic", customerPhone: "+375291112233", adultsCount: 1, childrenCount: 0 },
      { businessId, activityId, selectedSessionId: original.id, userId: null, publicationType: "EVENT",
        status: "NEW", customerName: "Synthetic guest", customerPhone: "+375291112234", adultsCount: 1, childrenCount: 0 },
    ] });
    const command = {
      activityId, businessId, actorUserId, sessionId: original.id, requestKey: randomUUID(),
      expectedActivityUpdatedAt: activity.updatedAt, action: { kind: "TRANSFER" as const, newStartsAt: at("13:00") },
    };
    const errorCode = (code: string) => (error: unknown) => error instanceof EventSessionChangeError && error.code === code;
    await assert.rejects(executeEventSessionChange(db, { ...command, actorUserId: outsider }), errorCode("FORBIDDEN"));
    const requestOnly = await db.activity.update({ where: { id: activityId }, data: { bookingMode: "REQUEST_ONLY" } });
    await assert.rejects(executeEventSessionChange(db, { ...command, expectedActivityUpdatedAt: requestOnly.updatedAt }),
      errorCode("UNSUPPORTED"));
    assert.equal(await db.eventSessionChange.count({ where: { activityId } }), 0);
    command.expectedActivityUpdatedAt = (await db.activity.update({
      where: { id: activityId }, data: { bookingMode: "USE_PUBLICATION_SLOTS" },
    })).updatedAt;
    await assert.rejects(executeEventSessionChange(db, { ...command, action: { kind: "TRANSFER", newStartsAt: at("15:00") } }), errorCode("INVALID_CHANGE"));
    assert.equal((await db.activitySession.findUniqueOrThrow({ where: { id: original.id } })).withdrawnAt, null);
    assert.equal(await db.eventSessionChange.count({ where: { activityId } }), 0);
    assert.deepEqual(await processEventSessionNoticePage(db, { operationId: "missing", familyReads: false }), { processed: false, inserted: 0 });
    // A sub-minute instant cannot round-trip through the editor. Verify rollback
    // of both the schedule write and withdrawal after materialization.
    await assert.rejects(executeEventSessionChange(db, {
      ...command, action: { kind: "TRANSFER", newStartsAt: new Date(at("13:00").getTime() + 1) },
    }), errorCode("INVALID_CHANGE"));
    assert.equal((await db.activitySession.findUniqueOrThrow({ where: { id: original.id } })).withdrawnAt, null);
    assert.deepEqual((await db.activity.findUniqueOrThrow({ where: { id: activityId } })).scheduleJson, schedule("12:00", "15:00"));
    const changed = await executeEventSessionChange(db, command);
    assert.deepEqual((await db.activity.findUniqueOrThrow({ where: { id: activityId } })).scheduleJson,
      { ...schedule("13:00", "15:00"), dates: [date], startTime: "13:00", endTime: "14:00" });
    assert.equal(changed.oldSessionId, original.id);
    assert.ok(changed.newSessionId);
    assert.ok((await db.activitySession.findUniqueOrThrow({ where: { id: original.id } })).withdrawnAt);
    assert.equal((await db.activitySession.findUniqueOrThrow({ where: { id: other.id } })).withdrawnAt, null);
    assert.equal((await db.planItem.findUniqueOrThrow({ where: { id: plan.id } })).startsAt?.getTime(), original.startsAt.getTime());
    // Model a transaction that began before the booking and withdrew the session afterwards.
    await db.eventSessionChange.update({ where: { id: changed.id }, data: {
      createdAt: new Date(original.createdAt.getTime() - 1000),
    } });
    await db.userNotificationPreference.create({ data: {
      userId: outsider, notificationType: "REMINDER", inAppEnabled: false,
    } });
    await db.planItem.create({ data: {
      userId: outsider, activityId, date, startsAt: original.startsAt, createdAt: original.createdAt,
    } });
    await db.planItem.create({ data: {
      userId: actorUserId, activityId, date, startsAt: original.startsAt,
      createdAt: new Date(changed.oldWithdrawnAt.getTime() + 1000),
    } });
    const runNotices = () => runEventSessionChangeNotices(db, { operationId: changed.id, familyReads: false });
    assert.deepEqual(await runNotices(), { processedPages: 2, inserted: 1 }, "booking and plan recipient must not duplicate");
    assert.deepEqual(await runNotices(), { processedPages: 0, inserted: 0 });
    const noticeState = await db.eventSessionChange.findUniqueOrThrow({ where: { id: changed.id } });
    assert.equal(noticeState.noticePhase, "DONE");
    assert.equal(noticeState.noticeGuestCount, 1);
    assert.equal(await db.notification.count({ where: { entityId: activityId, userId: { in: [outsider, actorUserId] } } }), 0);
    const notices = await db.notification.findMany({ where: { userId: customer, entityId: activityId, type: "REMINDER" }, include: { deliveries: true } });
    assert.equal(notices.length, 1);
    assert.match(notices[0]!.body, /автоматически не перенесены/);
    assert.deepEqual(notices[0]!.deliveries.map(row => [row.channel, row.status]), [["IN_APP", "SENT"]]);
    assert.equal((await executeEventSessionChange(db, command)).id, changed.id);
    await assert.rejects(executeEventSessionChange(db, { ...command, action: { kind: "CANCEL" } }), errorCode("KEY_REUSED"));
    await assert.rejects(executeEventSessionChange(db, { ...command, requestKey: randomUUID() }), errorCode("STALE"));
    const request = await db.bookingRequest.findFirstOrThrow({ where: { activityId, userId: customer } });
    const planState = async () => (await getPlanBookingStates(customer, [plan.id])).get(plan.id);
    assert.equal((await planState())?.label, "Сеанс отменён");
    assert.equal((await planState())?.sessionUnavailable, true);
    const parentView = async () => (await getParentBookings(customer)).active.find(item => item.id === request.id);
    assert.deepEqual((await parentView())?.sessionChange, {
      operationId: changed.id, replacement: at("13:00").toISOString(), declined: false,
    });
    const answer = { bookingId: request.id, operationId: changed.id, userId: customer, accept: true };
    await assert.rejects(answerSessionTransfer(db, { ...answer, userId: outsider }), errorCode("FORBIDDEN"));
    const occupied = await db.bookingRequest.create({ data: {
      businessId, activityId, selectedSessionId: changed.newSessionId, publicationType: "EVENT",
      status: "CONFIRMED", customerName: "Occupied", customerPhone: "+375291112239", adultsCount: 1, childrenCount: 0,
    } });
    await assert.rejects(answerSessionTransfer(db, answer), errorCode("INVALID_CHANGE"));
    assert.deepEqual((await db.planItem.findUniqueOrThrow({ where: { id: plan.id } })).startsAt, original.startsAt);
    assert.equal((await db.bookingRequest.findUniqueOrThrow({ where: { id: request.id } })).selectedSessionId, original.id);
    await db.bookingRequest.delete({ where: { id: occupied.id } });
    // The replacement is empty, but a legacy date-only link already reserves this time.
    const duplicate = await db.bookingRequest.create({ data: {
      businessId, activityId, publicationType: "EVENT", requestedDate: new Date(date), requestedTime: "13:00",
      status: "NEW", customerName: "Duplicate", customerPhone: "+375291112233", adultsCount: 1, childrenCount: 0,
    } });
    await assert.rejects(answerSessionTransfer(db, answer), errorCode("INVALID_CHANGE"));
    assert.deepEqual((await db.planItem.findUniqueOrThrow({ where: { id: plan.id } })).startsAt, original.startsAt);
    await db.bookingRequest.delete({ where: { id: duplicate.id } });
    const family = await db.family.create({ data: {} });
    transferFamilyId = family.id;
    await db.familyMembership.createMany({ data: [
      { familyId: family.id, userId: outsider, role: "OWNER" },
      { familyId: family.id, userId: customer, role: "ADULT", historyAccess: "ALL" },
    ] });
    process.env.FAMILY_CORE_READS = "1";
    await db.planItem.update({ where: { id: plan.id }, data: {
      userId: outsider, familyId: family.id, visibility: "PRIVATE",
    } });
    await assert.rejects(answerSessionTransfer(db, answer), errorCode("STALE"));
    await db.planItem.update({ where: { id: plan.id }, data: { visibility: "FAMILY" } });
    const replacementBusiness = await db.business.create({ data: { ownerUserId: outsider, name: "Reassigned organizer" } });
    try {
      await db.activity.update({ where: { id: activityId }, data: { businessId: replacementBusiness.id } });
      assert.equal((await answerSessionTransfer(db, answer)).replay, false);
      assert.equal((await db.bookingRequest.findUniqueOrThrow({ where: { id: request.id } })).businessId, businessId);
    } finally {
      await db.activity.update({ where: { id: activityId }, data: { businessId } });
      await db.business.delete({ where: { id: replacementBusiness.id } });
    }
    assert.equal((await answerSessionTransfer(db, answer)).replay, true);
    await assert.rejects(answerSessionTransfer(db, { ...answer, accept: false }), errorCode("KEY_REUSED"));
    assert.deepEqual((await db.planItem.findUniqueOrThrow({ where: { id: plan.id } })).startsAt, at("13:00"));
    const moved = await db.bookingRequest.findUniqueOrThrow({ where: { id: request.id } });
    assert.equal(moved.selectedSessionId, changed.newSessionId);
    assert.equal(moved.status, "NEW");
    assert.ok(moved.responseDueAt && moved.responseDueAt.getTime() > Date.now() + 23 * 3600000,
      "new response window replaces the one-hour deadline of the original request");
    assert.equal((await parentView())?.sessionChange, undefined);
    assert.equal((await planState())?.sessionUnavailable, undefined);
    assert.equal((await planState())?.requestedTime, "13:00");
    const declined = await db.bookingRequest.create({ data: {
      businessId, activityId, selectedSessionId: original.id, userId: outsider, publicationType: "EVENT",
      status: "CONFIRMED", customerName: "Synthetic", customerPhone: "+375291112237", adultsCount: 1, childrenCount: 0,
      createdAt: original.createdAt,
    } });
    const decline = { ...answer, bookingId: declined.id, userId: outsider, accept: false };
    await answerSessionTransfer(db, decline);
    assert.equal((await answerSessionTransfer(db, decline)).replay, true);
    assert.equal((await getParentBookings(outsider)).active.find(b => b.id === declined.id)?.sessionChange?.declined, true);
    assert.equal((await db.bookingRequest.findUniqueOrThrow({ where: { id: declined.id } })).selectedSessionId, original.id);
    assert.equal(await db.notification.count({ where: { userId: actorUserId, entityId: request.id } }), 1);
    const current = await db.activity.findUniqueOrThrow({ where: { id: activity.id } });
    assert.deepEqual(current.nextOccurrenceAt, at("13:00"));
    const cancelCommand = {
      ...command, sessionId: other.id, expectedActivityUpdatedAt: current.updatedAt, action: { kind: "CANCEL" as const },
    };
    const attempts = await Promise.allSettled([randomUUID(), randomUUID()].map(requestKey =>
      executeEventSessionChange(db, { ...cancelCommand, requestKey })));
    const winner = attempts.find(result => result.status === "fulfilled");
    const loser = attempts.find(result => result.status === "rejected");
    assert.ok(winner && loser);
    assert.ok(errorCode("STALE")(loser.reason));
    const cancel = winner.value;
    const remaining = await db.activity.findUniqueOrThrow({ where: { id: activityId } });
    assert.deepEqual(remaining.nextOccurrenceAt, at("13:00"));
    assert.deepEqual(remaining.scheduleJson, { ...schedule("13:00"), dates: [date], startTime: "13:00", endTime: "14:00" });
    await assert.rejects(executeEventSessionChange(db, {
      ...command, requestKey: randomUUID(), sessionId: changed.newSessionId!, expectedActivityUpdatedAt: remaining.updatedAt,
      action: { kind: "CANCEL" },
    }), errorCode("UNSUPPORTED"));
    const calendar = await db.activity.update({ where: { id: activityId }, data: {
      scheduleJson: { ...schedule("13:00"), timeSlots: { dates: [{ isoDate: date }] } },
    } });
    await assert.rejects(executeEventSessionChange(db, {
      ...command, requestKey: randomUUID(), sessionId: changed.newSessionId!, expectedActivityUpdatedAt: calendar.updatedAt,
      action: { kind: "TRANSFER", newStartsAt: at("16:00") },
    }), errorCode("UNSUPPORTED"));
    assert.equal(cancel.newSessionId, null);
    assert.ok((await db.activitySession.findUniqueOrThrow({ where: { id: other.id } })).withdrawnAt);
    assert.equal(await db.eventSessionChange.count({ where: { activityId } }), 2);
    // Keep the direct business ID, but transfer the Place to another business.
    const newOwner = await db.business.create({ data: { ownerUserId: outsider, name: "Other owner" } });
    const venue = await db.place.create({ data: {
      title: "Test venue", shortDesc: "Fixture", createdByUserId: outsider, ownerBusinessId: newOwner.id,
    } });
    try {
      await db.activity.update({ where: { id: activityId }, data: { placeId: venue.id } });
      assert.equal((await executeEventSessionChange(db, command)).id, changed.id);
      const recipients = await listEventSessionChangeRecipients(db, {
        businessId, activityId, sessionId: original.id, source: "booking",
      });
      assert.ok(recipients.userIds.includes(outsider));
      assert.equal(recipients.unreachableBookings, 1);
      const foreign = await listEventSessionChangeRecipients(db, {
        businessId: newOwner.id, activityId, sessionId: original.id, source: "booking",
      });
      assert.deepEqual(foreign, { userIds: [], unreachableBookings: 0, nextCursor: null });
      assert.deepEqual(await processEventSessionNoticePage(db, { operationId: cancel.id }), { processed: true, inserted: 0 });
      assert.notEqual((await db.eventSessionChange.findUniqueOrThrow({ where: { id: cancel.id } })).noticePhase, "SUPERSEDED");
    } finally {
      await db.activity.update({ where: { id: activityId }, data: { placeId: null } });
      await db.place.delete({ where: { id: venue.id } });
      await db.business.delete({ where: { id: newOwner.id } });
    }
    // Requeue the fixture to exercise restoration independently of ownership.
    await db.eventSessionChange.update({ where: { id: cancel.id }, data: { noticePhase: "BOOKING" } });
    // Restoring an occurrence before its queued page runs invalidates the old notice.
    await db.activitySession.update({ where: { id: other.id }, data: { withdrawnAt: null } });
    assert.deepEqual(await processEventSessionNoticePage(db, { operationId: cancel.id, familyReads: false }), { processed: true, inserted: 0 });
    assert.equal((await db.eventSessionChange.findUniqueOrThrow({ where: { id: cancel.id } })).noticePhase, "SUPERSEDED");
  } finally {
    if (previousReads === undefined) delete process.env.FAMILY_CORE_READS;
    else process.env.FAMILY_CORE_READS = previousReads;
    if (activityId) {
      await db.notification.deleteMany({ where: { entityId: activityId, userId: { in: users } } });
      await db.bookingRequest.deleteMany({ where: { activityId } });
      await db.eventSessionChange.deleteMany({ where: { activityId } });
      await db.planItem.deleteMany({ where: { activityId } });
      await db.activity.deleteMany({ where: { id: activityId } });
    }
    if (transferFamilyId) await db.family.deleteMany({ where: { id: transferFamilyId } });
    if (businessId) await db.business.deleteMany({ where: { id: businessId } });
    await db.user.deleteMany({ where: { id: { in: users } } });
    await db.$disconnect();
  }
});
