import { utcEventTimestampSql } from "@/server/services/analytics/canonicalAudience";
import { NextRequest } from "next/server";
import { GET as runMonitor } from "@/app/api/cron/boost-fulfillment/route";
import { checkBoostFulfillment } from "./boostFulfillment.service";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";
import prisma from "@/lib/prisma";
import { getAdminBoostRegistry, parseBoostRegistryFilters, boostIntervalStatus } from "./adminBoostRegistry.service";
import { getBusinessPublicationBookingCounts } from "../business/businessPublicationBookings";
import { getPublicationPromotionPeriods, getActiveBoostEndByActivityIds, parsePromotionHistoryCursor, PROMOTION_HISTORY_PAGE_SIZE } from "./boostPerformance.service";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl || !["localhost", "127.0.0.1"].includes(new URL(databaseUrl).hostname) ||
    !new URL(databaseUrl).pathname.endsWith("_test")) {
  throw new Error("Boost history tests require disposable localhost PostgreSQL");
}

const prefix = `boost-performance-${Date.now()}`;
let ownerUserId = "";
let businessId = "";
let activityId = "";

async function recordEvents(
  createdAt: Date,
  events: Array<"PAGE_VIEW" | "CARD_VIEW" | "DETAIL_OPEN" | "SAVE" | "PLAN_ADD" | "CTA_CLICK">,
) {
  await prisma.userEvent.createMany({
    data: events.map((eventType) => ({
      eventType,
      entityType: "EVENT",
      entityId: activityId,
      createdAt,
    })),
  });
}

test.before(async () => {
  const owner = await prisma.user.create({
    data: { email: `${prefix}@example.invalid`, role: "BUSINESS_OWNER" },
  });
  ownerUserId = owner.id;

  const business = await prisma.business.create({
    data: { name: prefix, ownerUserId, status: "APPROVED", operationalStatus: "ACTIVE" },
  });
  businessId = business.id;

  const activity = await prisma.activity.create({
    data: {
      ownerUserId,
      businessId,
      title: prefix,
      shortDesc: "fixture",
      type: "EVENT",
      scheduleMode: "ONE_TIME",
    },
  });
  activityId = activity.id;

  await prisma.boost.createMany({
    data: [
      {
        activityId,
        businessId,
        startAt: new Date("2026-08-10T10:00:00.000Z"),
        endAt: new Date("2026-08-12T10:00:00.000Z"),
        durationDays: 2,
      },
      {
        activityId,
        businessId,
        startAt: new Date("2026-08-21T09:00:00.000Z"),
        endAt: new Date("2026-08-22T09:00:00.000Z"),
        durationDays: 1,
      },
    ],
  });

  await recordEvents(new Date("2026-08-09T12:00:00.000Z"), ["CARD_VIEW", "CARD_VIEW", "PLAN_ADD"]);
  await recordEvents(new Date("2026-08-11T12:00:00.000Z"), [
    "CARD_VIEW",
    "CARD_VIEW",
    "CARD_VIEW",
    "CARD_VIEW",
    "CARD_VIEW",
    "CARD_VIEW",
    "SAVE",
    "SAVE",
    "PLAN_ADD",
    "PLAN_ADD",
    "PLAN_ADD",
    "CTA_CLICK",
  ]);
  await recordEvents(new Date("2026-08-21T07:00:00.000Z"), ["CARD_VIEW"]);
  await recordEvents(new Date("2026-08-21T10:00:00.000Z"), [
    "CARD_VIEW",
    "CARD_VIEW",
    "CARD_VIEW",
    "PAGE_VIEW",
    "DETAIL_OPEN",
    "PLAN_ADD",
  ]);
});

test.after(async () => {
  await prisma.bookingRequest.deleteMany({ where: { activityId } });
  await prisma.userEvent.deleteMany({ where: { entityId: activityId } });
  await prisma.boost.deleteMany({ where: { activityId } });
  await prisma.activity.deleteMany({ where: { id: activityId } });
  await prisma.business.deleteMany({ where: { id: businessId } });
  await prisma.user.deleteMany({ where: { id: ownerUserId } });
  await prisma.$disconnect();
});

test("returns sorted Boost history with per-period metrics and an equal preceding baseline", async () => {
  const now = new Date("2026-08-21T12:00:00.000Z");
  const result = await getPublicationPromotionPeriods({ entityType: "EVENT", entityId: activityId, businessId, now });
  assert.equal(result.periods.length, 2);
  assert.equal(result.nextCursor, null);
  assert.equal((await getActiveBoostEndByActivityIds([activityId], now)).get(activityId)?.toISOString(), "2026-08-22T09:00:00.000Z");
  const [active, completed] = result.periods;
  assert.equal(active?.isActive, true);
  assert.equal(active?.metrics.views, 3);
  assert.equal(active?.metrics.opens, 1);
  assert.equal(active?.metrics.planAdds, 1);
  assert.equal(active?.baselineMetrics.views, 1);
  assert.equal(active?.baselineMetrics.planAdds, 0);
  assert.equal(active?.comparison.viewsMultiplier, 3);
  assert.equal(active?.comparison.planAddsPercentChange, null);

  assert.equal(completed?.isActive, false);
  assert.equal(completed?.metrics.views, 6);
  assert.equal(completed?.metrics.saves, 2);
  assert.equal(completed?.metrics.planAdds, 3);
  assert.equal(completed?.metrics.ctaClicks, 1);
  assert.equal(completed?.baselineMetrics.views, 2);
  assert.equal(completed?.baselineMetrics.planAdds, 1);
  assert.equal(completed?.comparison.viewsMultiplier, 3);
  assert.equal(completed?.comparison.planAddsPercentChange, 200);
  // Нажатие без targetAction попадает в общий счётчик, но не в список действий; заявок не было.
  assert.deepEqual([completed?.actions, completed?.requests, completed?.baselineRequests], [[], 0, 0]);
});

test("returns an empty, non-promoted shape for events without Boost history", async () => {
  const now = new Date("2026-08-21T12:00:00.000Z");
  assert.equal((await getActiveBoostEndByActivityIds(["unknown-activity"], now)).size, 0);
  assert.equal((await getActiveBoostEndByActivityIds([activityId], new Date("2026-08-23T00:00:00.000Z"))).size, 0);
  const result = await getPublicationPromotionPeriods({ entityType: "EVENT", entityId: "unknown-activity", businessId, now });
  assert.deepEqual(result, { periods: [], nextCursor: null, pageSize: PROMOTION_HISTORY_PAGE_SIZE });
});

test("publication boost and booking reports are scoped to business and real client requests", async () => {
  const now = new Date("2026-08-21T12:00:00.000Z");
  const periods = await getPublicationPromotionPeriods({entityType:"EVENT",entityId:activityId,businessId,now});
  assert.equal(periods.periods.length,2);
  assert.equal(periods.periods[0]?.metrics.views,3);
  assert.equal((await getPublicationPromotionPeriods({entityType:"EVENT",entityId:activityId,businessId:"foreign",now})).periods.length,0);
  const base = {businessId,activityId,publicationType:"EVENT" as const,customerName:"Fixture",customerPhone:"+375291110000",createdAt:now};
  await prisma.bookingRequest.createMany({data:[
    {...base,status:"NEW"},{...base,status:"CONFIRMED"},{...base,status:"COMPLETED"},{...base,status:"NEW",source:"MANUAL",manualRequestKey:"fixture-manual",manualRequestHash:"fixture"},
  ]});
  const publications=[{entityType:"EVENT" as const,entityId:activityId}];
  const range={start:now,end:now};
  assert.deepEqual((await getBusinessPublicationBookingCounts({businessId,publications,range})).get("EVENT:"+activityId),{requests:3,confirmed:2,completed:1});
  assert.equal((await getBusinessPublicationBookingCounts({businessId:"foreign",publications,range})).size,0);
});


test("history keyset is bounded, stable on equal start times and excludes foreign business", async () => {
  const now = new Date("2026-08-21T12:00:00.000Z");
  const startAt = new Date("2026-08-01T10:00:00.000Z");
  const endAt = new Date("2026-08-02T10:00:00.000Z");
  const ids = Array.from({ length: 11 }, (_, i) => `${prefix}-page-${i}`);
  await prisma.boost.createMany({ data: ids.map(id => ({ id, activityId, businessId, startAt, endAt, durationDays: 1 })) });
  // Additional history with a different owner must not cross the tenant boundary.
  const params = { entityType: "EVENT" as const, entityId: activityId, businessId, now };
  try {
    const first = await getPublicationPromotionPeriods(params);
    assert.equal(first.periods.length, PROMOTION_HISTORY_PAGE_SIZE);
    assert.ok(first.nextCursor);
    const cursor = parsePromotionHistoryCursor(first.nextCursor);
    assert.ok(cursor);
    const second = await getPublicationPromotionPeriods({ ...params, cursor });
    assert.equal(second.periods.length, 3);
    assert.equal(second.nextCursor, null);
    const allIds = [...first.periods, ...second.periods].map(p => p.id);
    assert.equal(new Set(allIds).size, 13);
    for (const id of ids) assert.ok(allIds.includes(id));
    assert.equal((await getPublicationPromotionPeriods({ ...params, businessId: "foreign", cursor })).periods.length, 0);
    assert.equal(parsePromotionHistoryCursor("invalid|id"), null);
    assert.equal(parsePromotionHistoryCursor(`${startAt.toISOString()}|id|unexpected`), null);
    assert.equal(parsePromotionHistoryCursor(`${startAt.toISOString()}|id` )?.startAt.toISOString(), startAt.toISOString());
  } finally {
    await prisma.boost.deleteMany({ where: { id: { in: ids } } });
  }
});

test("fulfillment fails closed without a configured secret and valid bearer", async () => {
  const prior = process.env.CRON_SECRET;
  try {
    const request = new NextRequest("https://example.invalid/api/cron/boost-fulfillment");
    delete process.env.CRON_SECRET;
    assert.equal((await runMonitor(request)).status, 503);
    process.env.CRON_SECRET = "synthetic-only";
    assert.equal((await runMonitor(request)).status, 401);
  } finally {
    if (prior === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = prior;
  }
});

test("admin registry filters, counts and paginates persisted Boosts without treating legacy rows as paid", async () => {
  const now = new Date("2026-12-11T12:00:00.000Z");
  const hour = 3_600_000;
  const at = (hours: number) => new Date(now.getTime() + hours * hour);
  const filters = (params: Record<string, string> = {}) => parseBoostRegistryFilters({ businessId, ...params });
  await assert.rejects(getAdminBoostRegistry("MODERATOR", filters(), now), /Admin access required/);
  await assert.rejects(getAdminBoostRegistry("BUSINESS_OWNER", filters(), now), /Admin access required/);
  await assert.rejects(getAdminBoostRegistry(undefined, filters(), now), /Admin access required/);
  assert.equal(parseBoostRegistryFilters({ status: ["active", "completed"], page: "-1" }).status, "active");
  assert.equal(parseBoostRegistryFilters({ page: "-1" }).page, 1);
  assert.equal(boostIntervalStatus({ startAt: at(0), endAt: at(1) }, now), "active");
  assert.equal(boostIntervalStatus({ startAt: at(-1), endAt: now }, now), "completed");
  assert.equal(boostIntervalStatus({ startAt: at(1), endAt: at(2) }, now), "scheduled");

  const before = (await getAdminBoostRegistry("ADMIN", filters(), now)).summary;
  let eventId: string | undefined;
  let placeId: string | undefined;
  let offerId: string | undefined;
  let accountId: string | undefined;
  let staffId: string | undefined;
  const ids = ["active", "paid", "scheduled", "completed", "offer", "legacy-priced", ...Array.from({ length: 26 }, (_, i) => "old-" + i)].map(s => prefix + "-admin-" + s);
  const [activeId, paidId, scheduledId, completedId, offerBoostId, legacyPricedId, ...oldIds] = ids;
  const oldAppEnv = process.env.APP_ENV;
  const oldClasses = process.env.ENABLE_PUBLIC_CLASSES;
  try {
    const event = await prisma.activity.create({ data: {
      ownerUserId, businessId, title: prefix + " published", shortDesc: "fixture",
      type: "EVENT", scheduleMode: "ALWAYS", status: "PUBLISHED",
    } });
    eventId = event.id;
    const place = await prisma.place.create({ data: {
      title: prefix + " place", shortDesc: "fixture", activityTypes: [], ageTags: [], visitFormats: [],
      createdByUserId: ownerUserId, ownerBusinessId: businessId, status: "PUBLISHED",
    } });
    placeId = place.id;
    const offer = await prisma.offer.create({ data: { placeId, title: prefix + " offer", kind: "SERVICE", status: "PUBLISHED" } });
    offerId = offer.id;
    const account = await prisma.billingAccount.create({ data: { businessId } });
    accountId = account.id;
    const charge = await prisma.billingTransaction.create({ data: {
      billingAccountId: account.id, type: "FEATURE_CHARGE", status: "SUCCEEDED", amount: -5, description: "Synthetic Boost",
      referenceType: "EVENT", referenceId: paidId, occurredAt: at(-2),
    } });
    await prisma.billingTransaction.createMany({ data: (["SUCCEEDED", "FAILED"] as const).map(status => ({
      billingAccountId: account.id, type: "REFUND" as const, parentTransactionId: charge.id,
      status, amount: "1.25", occurredAt: at(-1), description: "Synthetic refund",
    })) });
    const staff = await prisma.user.create({ data: { email: prefix + "-staff@example.invalid", role: "ADMIN" } });
    staffId = staff.id;
    await prisma.boost.createMany({ data: [
      { id: activeId, businessId, activityId: event.id, startAt: now, endAt: at(24), isFreeDaily: true, freeDailyDateKey: "2026-12-11", durationDays: 1, price: 0, currency: "BYN" },
      // Current paid-event writer leaves Boost.businessId null; buyer is in the ledger.
      { id: paidId, activityId, billingTransactionId: charge.id, price: 5, startAt: at(-2), endAt: at(2) },
      { id: scheduledId, businessId, activityId: event.id, startAt: at(1), endAt: at(2) },
      { id: completedId, businessId, activityId: event.id, startAt: at(-1), endAt: now },
      { id: offerBoostId, businessId, offerId, startAt: at(-3), endAt: at(1) },
      { id: legacyPricedId, businessId, activityId: event.id, price: 5, startAt: at(-4), endAt: at(-2) },
      ...oldIds.map(id => ({ id, businessId, activityId: event.id, startAt: at(-31 * 24), endAt: at(-30 * 24) })),
    ] });
    await prisma.userEvent.createMany({ data: [
      { entityType: "EVENT", entityId: activityId, eventType: "CARD_VIEW", createdAt: at(-2) },
      { entityType: "EVENT", entityId: activityId, eventType: "DETAIL_OPEN", createdAt: at(-1) },
      { entityType: "EVENT", entityId: activityId, eventType: "SAVE", createdAt: at(-1) },
      { entityType: "EVENT", entityId: activityId, eventType: "CARD_VIEW", createdAt: now },
      { entityType: "EVENT", entityId: activityId, eventType: "CARD_VIEW", createdAt: at(-1), userId: staff.id },
    ] });
    process.env.APP_ENV = "production";
    process.env.ENABLE_PUBLIC_CLASSES = "false";
    const active = await getAdminBoostRegistry("ADMIN", filters({ detail: paidId }), now);
    assert.deepEqual(active.rows.map(row => row.id), [activeId, paidId, offerBoostId]);
    assert.deepEqual(active.rows.map(row => row.kind), ["free", "paid", "legacy"]);
    assert.deepEqual(active.rows.map(row => row.available), [true, false, false]);
    assert.deepEqual(active.rows.map(row => row.debit), [null, { amount: "5.00", at: at(-2) }, null]);
    assert.deepEqual(active.detail?.refunds.map(r => r.amount), ["1.25"]);
    assert.equal(active.rows[1]?.businessId, businessId);
    assert.equal(active.rows[1]?.businessName, prefix);
    assert.deepEqual(active.detail?.metrics, { views: 1, opens: 1, saves: 1, planAdds: 0, ctaClicks: 0 });
    assert.equal(active.summary.active - before.active, 3);
    assert.equal(active.summary.activeBusinesses - before.activeBusinesses, 1);
    assert.equal(active.summary.started - before.started, 5);
    assert.equal(active.summary.businesses - before.businesses, 1);
    assert.equal(active.summary.free - before.free, 1);
    assert.equal(active.summary.paid - before.paid, 1);
    assert.equal(active.summary.legacy - before.legacy, 3);
    assert.deepEqual((await getAdminBoostRegistry("ADMIN", filters({ kind: "paid", q: prefix }), now)).rows.map(row => row.id), [paidId]);
    assert.deepEqual((await getAdminBoostRegistry("ADMIN", filters({ status: "scheduled", detail: scheduledId }), now)).detail, { id: scheduledId, metrics: null, refunds: [] });
    assert.deepEqual((await getAdminBoostRegistry("ADMIN", filters({ status: "completed", kind: "legacy", period: "7" }), now)).rows.map(row => row.id), [completedId, legacyPricedId]);
    const first = await getAdminBoostRegistry("ADMIN", filters({ status: "completed" }), now);
    const second = await getAdminBoostRegistry("ADMIN", filters({ status: "completed", page: "999" }), now);
    assert.equal(first.rows.length, 25);
    assert.equal(second.pagination.page, second.pagination.totalPages);
    assert.equal(new Set([...first.rows, ...second.rows].map(row => row.id)).size, first.pagination.total);
    assert.equal((await getAdminBoostRegistry("ADMIN", filters({ detail: completedId }), now)).detail, null);
    process.env.ENABLE_PUBLIC_CLASSES = "true";
    // A monitored period can complete with no clicks or impressions.
    const start = at(-1);
    const stop = new Date(start.getTime() + 600_000);
    await prisma.boost.update({ where: { id: paidId }, data: {
      activityId: event.id, currency: "BYN", startAt: start, endAt: stop,
    } });
    await prisma.$executeRaw`INSERT INTO "BoostFulfillment" ("chargeId","boostId","startAt","endAt","checkedAt")
      VALUES (${charge.id}, ${paidId}, ${utcEventTimestampSql(start)}, ${utcEventTimestampSql(stop)}, ${utcEventTimestampSql(start)})`;
    const current = async () => (await getAdminBoostRegistry("ADMIN", filters(), now)).revenue;
    const pending = await current();
    assert.equal(pending.pending, "3.75");
    assert.equal(Number(pending.confirmed), 0);
    const running = new Date(start.getTime() + 300_000);
    assert.deepEqual(await checkBoostFulfillment(running), { checked: 1, confirmed: 0, blocked: 0 });
    // Last event occurrence is after service completion but before the cron runs.
    await prisma.activity.update({ where: { id: event.id }, data: {
      scheduleMode: "ONE_TIME", nextOccurrenceAt: new Date(stop.getTime() + 60_000),
    } });
    // A delayed job after service completion does not extend the monitoring interval.
    const results = await Promise.all([checkBoostFulfillment(now), checkBoostFulfillment(now)]);
    assert.equal(results.reduce((sum, r) => sum + r.confirmed, 0), 1);
    assert.equal((await checkBoostFulfillment(now)).checked, 0);
    assert.deepEqual(await current(), { debited: "5.00", returned: "1.25", pending: "0", blocked: "0", gross: "5.00", confirmed: "3.75" });
    const finalRefund = await prisma.billingTransaction.create({ data: {
      billingAccountId: account.id, parentTransactionId: charge.id, type: "REFUND",
      status: "SUCCEEDED", currency: "BYN", amount: "3.75", occurredAt: now, description: "Remaining refund",
    } });
    assert.equal(Number((await current()).confirmed), 0);
    await prisma.billingTransaction.delete({ where: { id: finalRefund.id } });
    for (const reason of ["gap", "canceled", "free", "bonus", "missing activation"]) {
      await prisma.$executeRaw`UPDATE "BoostFulfillment" SET "confirmedAt" = NULL, "activatedAt" = NULL,
        "blockedAt" = NULL, "checkedAt" = ${utcEventTimestampSql(start)} WHERE "chargeId" = ${charge.id}`;
      await prisma.billingTransaction.update({ where: { id: charge.id }, data: {
        status: reason === "canceled" ? "CANCELED" : "SUCCEEDED", affectsAdvertisingDeposit: reason !== "bonus",
      } });
      await prisma.boost.update({ where: { id: paidId }, data: {
        isFreeDaily: reason === "free", freeDailyDateKey: reason === "free" ? "2026-12-10" : null, businessId,
      } });
      if (reason === "gap") {
        await prisma.$executeRaw`UPDATE "BoostFulfillment" SET "checkedAt" = ${utcEventTimestampSql(at(-2))}
          WHERE "chargeId" = ${charge.id}`;
      }
      const result = await checkBoostFulfillment(reason === "missing activation" ? stop : running);
      assert.equal(result.blocked, 1, reason);
      const failed = await current();
      assert.equal(Number(failed.gross), 0);
      assert.equal(Number(failed.pending), 0);
      if (reason === "gap") assert.equal(failed.blocked, "3.75");
    }
    const enabled = await getAdminBoostRegistry("ADMIN", filters({ target: "offer" }), now);
    assert.deepEqual(enabled.rows.map(row => [row.id, row.available]), [[offerBoostId, true]]);
  } finally {
    if (oldAppEnv === undefined) delete process.env.APP_ENV; else process.env.APP_ENV = oldAppEnv;
    if (oldClasses === undefined) delete process.env.ENABLE_PUBLIC_CLASSES; else process.env.ENABLE_PUBLIC_CLASSES = oldClasses;
    await prisma.boost.deleteMany({ where: { id: { in: ids } } });
    // These fixture events have unique December timestamps; preserve the August history.
    await prisma.userEvent.deleteMany({ where: { entityId: activityId, createdAt: { gte: at(-2), lte: now } } });
    if (staffId) await prisma.user.delete({ where: { id: staffId } });
    if (accountId) await prisma.billingAccount.delete({ where: { id: accountId } });
    if (offerId) await prisma.offer.delete({ where: { id: offerId } });
    if (placeId) await prisma.place.delete({ where: { id: placeId } });
    if (eventId) await prisma.activity.delete({ where: { id: eventId } });
  }
});

test("offer fulfillment evaluates each paid cutoff and fails closed on uncertain late evidence", async () => {
  const start = new Date("2026-12-11T12:00:00.000Z");
  const minute = (n: number) => new Date(start.getTime() + n * 60_000);
  const end = minute(10);
  const late = minute(15);
  const originalBusiness = await prisma.business.findUniqueOrThrow({ where: { id: businessId }, select: { updatedAt: true } });
  const oldAppEnv = process.env.APP_ENV;
  const oldClasses = process.env.ENABLE_PUBLIC_CLASSES;
  let accountId: string | undefined;
  let placeId: string | undefined;
  let offerId: string | undefined;
  const boostIds: string[] = [];
  try {
    process.env.APP_ENV = "production";
    process.env.ENABLE_PUBLIC_CLASSES = "true";
    const place = await prisma.place.create({ data: {
      title: prefix + " cutoff place", shortDesc: "fixture", activityTypes: [], ageTags: [], visitFormats: [],
      createdByUserId: ownerUserId, ownerBusinessId: businessId, status: "PUBLISHED", updatedAt: start,
    } });
    placeId = place.id;
    const offer = await prisma.offer.create({ data: {
      placeId, title: prefix + " cutoff offer", kind: "SERVICE", status: "PUBLISHED", updatedAt: start,
    } });
    offerId = offer.id;
    const account = await prisma.billingAccount.create({ data: { businessId } });
    accountId = account.id;

    async function resetVisibility() {
      process.env.ENABLE_PUBLIC_CLASSES = "true";
      await prisma.business.update({ where: { id: businessId }, data: { operationalStatus: "ACTIVE", updatedAt: start } });
      await prisma.place.update({ where: { id: place.id }, data: { status: "PUBLISHED", archivedAt: null, updatedAt: start } });
      await prisma.offer.update({ where: { id: offer.id }, data: { status: "PUBLISHED", archivedAt: null, updatedAt: start } });
    }
    async function createWindow(label: string, from = start, until = end, checked = from, activated: Date | null = null) {
      const id = prefix + "-offer-cutoff-" + label;
      boostIds.push(id);
      const charge = await prisma.billingTransaction.create({ data: {
        billingAccountId: account.id, type: "FEATURE_CHARGE", status: "SUCCEEDED", amount: "-5.00",
        currency: "BYN", affectsAdvertisingDeposit: true, description: "Synthetic offer Boost",
        referenceType: "OFFER", referenceId: id, occurredAt: from,
      } });
      await prisma.boost.create({ data: {
        id, businessId, offerId: offer.id, billingTransactionId: charge.id,
        price: 5, currency: "BYN", startAt: from, endAt: until,
      } });
      await prisma.boostFulfillment.create({ data: {
        chargeId: charge.id, boostId: id, startAt: from, endAt: until, checkedAt: checked, activatedAt: activated,
      } });
      return charge.id;
    }

    for (const scenario of ["stable late", "exact cutoff", "republished late", "unpublished late",
      "place changed late", "business changed late", "gap", "no activation", "classes disabled"]) {
      await resetVisibility();
      const chargeId = await createWindow(scenario);
      if (scenario !== "gap" && scenario !== "no activation") {
        assert.deepEqual(await checkBoostFulfillment(minute(5)), { checked: 1, confirmed: 0, blocked: 0 }, scenario);
      }
      if (scenario === "republished late") {
        await prisma.offer.update({ where: { id: offer.id }, data: { status: "DRAFT", updatedAt: minute(9) } });
        await prisma.offer.update({ where: { id: offer.id }, data: { status: "PUBLISHED", updatedAt: minute(11) } });
      }
      if (scenario === "unpublished late") await prisma.offer.update({
        where: { id: offer.id }, data: { status: "DRAFT", updatedAt: minute(11) },
      });
      if (scenario === "place changed late") await prisma.place.update({
        where: { id: place.id }, data: { updatedAt: minute(11) },
      });
      if (scenario === "business changed late") await prisma.business.update({
        where: { id: businessId }, data: { updatedAt: minute(11) },
      });
      if (scenario === "gap") await prisma.boostFulfillment.update({
        where: { chargeId }, data: { checkedAt: minute(-1), activatedAt: minute(1) },
      });
      if (scenario === "classes disabled") process.env.ENABLE_PUBLIC_CLASSES = "false";
      const confirmed = scenario === "stable late" || scenario === "exact cutoff";
      const checkAt = scenario === "exact cutoff" ? end : late;
      assert.deepEqual(await checkBoostFulfillment(checkAt), {
        checked: 1, confirmed: confirmed ? 1 : 0, blocked: confirmed ? 0 : 1,
      }, scenario);
      const fulfillment = await prisma.boostFulfillment.findUniqueOrThrow({ where: { chargeId } });
      assert.equal(fulfillment.confirmedAt?.getTime() ?? null, confirmed ? checkAt.getTime() : null, scenario);
      assert.equal(fulfillment.blockedAt?.getTime() ?? null, confirmed ? null : checkAt.getTime(), scenario);
    }

    // One offer can have distinct paid windows. A later update must not make
    // an earlier cutoff eligible just because the later cutoff is eligible.
    await resetVisibility();
    const earlier = await createWindow("earlier", start, end, minute(5), minute(5));
    const later = await createWindow("later", minute(5), minute(15), minute(10), minute(10));
    await prisma.offer.update({ where: { id: offer.id }, data: { updatedAt: minute(11) } });
    assert.deepEqual(await checkBoostFulfillment(minute(20)), { checked: 2, confirmed: 1, blocked: 1 });
    assert.ok((await prisma.boostFulfillment.findUniqueOrThrow({ where: { chargeId: earlier } })).blockedAt);
    assert.ok((await prisma.boostFulfillment.findUniqueOrThrow({ where: { chargeId: later } })).confirmedAt);

    // Batch capacity is bounded. An unchecked row must never silently become
    // earned revenue when the next run arrives outside the observation gap.
    await resetVisibility();
    const backlog = Array.from({ length: 401 }, (_, i) => ({
      boostId: prefix + "-offer-backlog-" + i,
      chargeId: prefix + "-charge-backlog-" + i,
    }));
    boostIds.push(...backlog.map(r => r.boostId));
    await prisma.billingTransaction.createMany({ data: backlog.map(r => ({
      id: r.chargeId, billingAccountId: account.id, type: "FEATURE_CHARGE" as const,
      status: "SUCCEEDED" as const, amount: "-5.00", currency: "BYN", affectsAdvertisingDeposit: true,
      description: "Synthetic backlog", referenceType: "OFFER" as const, referenceId: r.boostId, occurredAt: start,
    })) });
    await prisma.boost.createMany({ data: backlog.map(r => ({
      id: r.boostId, businessId, offerId: offer.id, billingTransactionId: r.chargeId,
      price: 5, currency: "BYN", startAt: start, endAt: minute(30),
    })) });
    await prisma.boostFulfillment.createMany({ data: backlog.map(r => ({
      chargeId: r.chargeId, boostId: r.boostId, startAt: start, endAt: minute(30), checkedAt: start,
    })) });
    assert.deepEqual(await checkBoostFulfillment(minute(5)), { checked: 400, confirmed: 0, blocked: 0 });
    const stillUnchecked = await prisma.boostFulfillment.findMany({
      where: { chargeId: { in: backlog.map(r => r.chargeId) }, activatedAt: null },
      select: { chargeId: true },
    });
    assert.equal(stillUnchecked.length, 1);
    const delayed = await checkBoostFulfillment(minute(11));
    assert.deepEqual(delayed, { checked: 400, confirmed: 0, blocked: 1 });
    const missed = await prisma.boostFulfillment.findUniqueOrThrow({ where: { chargeId: stillUnchecked[0].chargeId } });
    assert.ok(missed.blockedAt);
    assert.equal(missed.confirmedAt, null);
    assert.equal(await prisma.boostFulfillment.count({
      where: { chargeId: { in: backlog.map(r => r.chargeId) }, confirmedAt: { not: null } },
    }), 0);
  } finally {
    if (oldAppEnv === undefined) delete process.env.APP_ENV; else process.env.APP_ENV = oldAppEnv;
    if (oldClasses === undefined) delete process.env.ENABLE_PUBLIC_CLASSES; else process.env.ENABLE_PUBLIC_CLASSES = oldClasses;
    await prisma.boost.deleteMany({ where: { id: { in: boostIds } } });
    if (accountId) await prisma.billingAccount.delete({ where: { id: accountId } });
    if (offerId) await prisma.offer.delete({ where: { id: offerId } });
    if (placeId) await prisma.place.delete({ where: { id: placeId } });
    await prisma.business.update({ where: { id: businessId }, data: { updatedAt: originalBusiness.updatedAt } });
  }
});

test("notification runner reports Boost failure and continues other jobs", () => {
  const directory = mkdtempSync(join(tmpdir(), "boost-cron-contract-"));
  try {
    // All docker calls are synthetic. Never connect to a real container.
    writeFileSync(join(directory, "docker"), [
      "#!/bin/sh",
      'case "$*" in *"/api/cron/boost-fulfillment"*) exit "${MOCK_BOOST_EXIT:-0}";; esac',
      "exit 0",
      "",
    ].join("\n"), { mode: 0o755 });
    const script = fileURLToPath(new URL("../../../../scripts/deploy/run-prod-notification-jobs.sh", import.meta.url));
    const env = { ...process.env, PATH: directory + ":" + process.env.PATH, MAMAGO_APP_CONTAINER: "synthetic-only" };
    const failed = spawnSync("bash", [script], { env: { ...env, MOCK_BOOST_EXIT: "42" }, encoding: "utf8", timeout: 10_000 });
    assert.ifError(failed.error);
    assert.equal(failed.status, 1);
    assert.match(failed.stderr, /boost-fulfillment failed/);
    assert.doesNotMatch(failed.stdout, /finish boost-fulfillment/);
    const order = ["start plan-tomorrow-digests", "start boost-fulfillment", "start inbox-recover", "finish identity-retention-purge"];
    const positions = order.map(marker => failed.stdout.indexOf(marker));
    assert.ok(positions.every(i => i >= 0));
    assert.deepEqual([...positions].sort((a, b) => a - b), positions);
    const success = spawnSync("bash", [script], { env: { ...env, MOCK_BOOST_EXIT: "0" }, encoding: "utf8", timeout: 10_000 });
    assert.ifError(success.error);
    assert.equal(success.status, 0);
    assert.match(success.stdout, /finish boost-fulfillment/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
