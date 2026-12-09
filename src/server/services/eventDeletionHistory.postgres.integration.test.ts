import { resolveReportPublication, getPublicationReport } from "@/server/services/analytics/publicationReport.service";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test, after } from "node:test";
import { prismaBase as db } from "@/lib/prisma";
import { deleteActivity } from "./activity.service";
import { isContentLifecycleOperationError } from "./contentLifecycleOperation.service";
import { getBusinessPublicationsPerformance } from "./business/businessWorkspace.service";
import { businessOwnsPublication } from "./business/businessAnalyticsAccess";
import { getPublicationAnalyticsDetail } from "./analytics/analyticsContentPerformance.service";

import { eventAddressHash } from "@/server/services/events/eventSeoDeletionReview";
import { listEventPublicAddresses as reviewAddresses } from "@/server/services/events/eventSeoHistory";
import { ptDateYmd, shiftYmd } from "@/server/ops/metrics/collectors/googleSearchConsole";

const testProperty = "sc-domain:mamago.by";
process.env.GOOGLE_SEARCH_CONSOLE_SITE_URL = testProperty;
async function mockVerifiedSeoReview(id: string) {
  const paths = (await reviewAddresses(db,id)).map(a=>a.path);
  const endDate = shiftYmd(ptDateYmd(new Date()),-3);
  await db.eventSeoDeletionReview.create({data:{activityId:id,property:testProperty,addressHash:eventAddressHash(paths),startDate:shiftYmd(endDate,-364),endDate,clicks:0,impressions:0}});
}

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl || !["localhost", "127.0.0.1"].includes(new URL(databaseUrl).hostname)) {
  throw new Error("Event deletion history tests require a disposable localhost database");
}

function blockedWith(code: string, reason?: string) {
  return (error: unknown) => isContentLifecycleOperationError(error) &&
    error.code === code && (!reason || error.reasons.includes(reason));
}

after(async () => { await db.$disconnect(); });

test("hard-delete archived event without losing history or granting foreign access", async () => {
  const suffix = randomUUID();
  const owner = await db.user.create({ data: { email: `event-delete-owner-${suffix}@example.test` } });
  const outsider = await db.user.create({ data: { email: `event-delete-other-${suffix}@example.test` } });
  const business = await db.business.create({ data: { name: "Event deletion test", ownerUserId: owner.id } });
  const otherBusiness = await db.business.create({ data: { name: "Other business", ownerUserId: outsider.id } });
  await db.businessMember.createMany({ data: [
    { businessId: business.id, userId: owner.id, role: "OWNER" },
    { businessId: otherBusiness.id, userId: outsider.id, role: "OWNER" },
  ] });
  const ids: string[] = [];
  const createEvent = async (status: "ARCHIVED" | "PUBLISHED" | "DRAFT" = "ARCHIVED") => {
    const event = await db.activity.create({ data: {
      ownerUserId: owner.id, businessId: business.id, title: `Past event ${suffix}`,
      shortDesc: "Test", type: "EVENT", scheduleMode: "ONE_TIME", status,
    } });
    ids.push(event.id);
    return event;
  };

  try {
    const event = await createEvent();
    const session = await db.activitySession.create({ data: { activityId: event.id, startsAt: new Date("2026-01-01T10:00:00Z") } });
    await db.userEvent.createMany({ data: [
      { entityType: "EVENT", entityId: event.id, eventType: "CARD_VIEW" },
      { entityType: "EVENT", entityId: event.id, eventType: "DETAIL_OPEN" },
      { entityType: "EVENT", entityId: event.id, eventType: "CTA_CLICK" },
    ] });
    await db.searchDocument.create({ data: {
      entityType: "activity", entityId: event.id, title: event.title,
      searchText: event.title, metaLine: "", urlPath: "/test-event", isPublished: false,
    } });
    const ownerScope = { userId: owner.id, businessId: business.id };
    const before = (await getBusinessPublicationsPerformance(ownerScope)).find((r) => r.entityId === event.id);
    assert.ok(before);
    await assert.rejects(deleteActivity(event.id, outsider), blockedWith("EVENT_NOT_FOUND"));
    await assert.rejects(deleteActivity(event.id, { id: owner.id, role: "MODERATOR" }), blockedWith("CONTENT_DELETE_ARCHIVED_ADMIN_ONLY"));
    await assert.rejects(deleteActivity(event.id, owner), blockedWith("EVENT_SEO_REVIEW_REQUIRED"));
    await mockVerifiedSeoReview(event.id);
    await deleteActivity(event.id, owner);

    assert.equal(await db.activity.findUnique({ where: { id: event.id } }), null);
    assert.equal(await db.activitySession.findUnique({ where: { id: session.id } }), null);
    assert.equal(await db.searchDocument.count({ where: { entityType: "activity", entityId: event.id } }), 0);
    assert.equal(await db.userEvent.count({ where: { entityType: "EVENT", entityId: event.id } }), 3);
    const history = await db.deletedEventPublication.findUniqueOrThrow({ where: { id: event.id } });
    assert.equal(history.businessId, business.id);
    assert.equal(history.title, event.title);
    assert.equal(history.createdAt.getTime(), event.createdAt.getTime());
    const row = (await getBusinessPublicationsPerformance(ownerScope)).find((r) => r.entityId === event.id);
    assert.ok(row);
    assert.equal(row.status, "DELETED");
    assert.deepEqual(row.metrics, before.metrics);
    assert.equal(await businessOwnsPublication({ ...ownerScope, entityType: "EVENT", entityId: event.id }), true);
    assert.equal(await businessOwnsPublication({ userId: outsider.id, businessId: otherBusiness.id, entityType: "EVENT", entityId: event.id }), false);
    assert.equal((await getBusinessPublicationsPerformance({ userId: outsider.id, businessId: otherBusiness.id })).some((r) => r.entityId === event.id), false);
    const detail = await getPublicationAnalyticsDetail({ entityType: "EVENT", entityId: event.id, filters: { dateRange: "30d", city: "" } });
    assert.equal(detail.title, event.title);
    assert.equal(detail.metrics.ctaClicks, 1);
    assert.equal(detail.metrics.opens, 1);
    assert.deepEqual(await resolveReportPublication("EVENT",event.id),{businessId:business.id});
    const report = await getPublicationReport({entityType:"EVENT",entityId:event.id,businessId:business.id,range:{start:new Date(Date.now()-30*86400000),end:new Date(Date.now()+86400000)}});
    assert.equal(report.title,event.title);
    assert.equal(report.metrics.opens,detail.metrics.opens);

    // All historical relationship states remain intact until the dependent history models are detached safely.
    const withHistory = await createEvent();
    const idea = await db.idea.create({ data: { userId: outsider.id, activityId: withHistory.id } });
    const boost = await db.boost.create({ data: { activityId: withHistory.id, businessId: business.id,
      startAt: new Date("2026-01-01T00:00:00Z"), endAt: new Date("2026-01-02T00:00:00Z") } });
    const plan = await db.planItem.create({ data: { userId: outsider.id, activityId: withHistory.id, date: "2026-01-01", title: "Past plan" } });
    await assert.rejects(deleteActivity(withHistory.id, owner), blockedWith("CONTENT_HARD_DELETE_BLOCKED", "ideas"));
    assert.ok(await db.activity.findUnique({ where: { id: withHistory.id } }));
    assert.ok(await db.idea.findUnique({ where: { id: idea.id } }));
    assert.ok(await db.boost.findUnique({ where: { id: boost.id } }));
    assert.ok(await db.planItem.findUnique({ where: { id: plan.id } }));
    assert.equal(await db.deletedEventPublication.count({ where: { id: withHistory.id } }), 0);
    await db.idea.delete({ where: { id: idea.id } });
    await db.planItem.delete({ where: { id: plan.id } });
    await assert.rejects(deleteActivity(withHistory.id, owner), blockedWith("CONTENT_HARD_DELETE_BLOCKED", "eventBoosts"));

    const published = await createEvent("PUBLISHED");
    await assert.rejects(deleteActivity(published.id, owner), blockedWith("CONTENT_HARD_DELETE_BLOCKED", "statusNotDraft"));
    await db.business.update({ where: { id: business.id }, data: { operationalStatus: "DISABLED" } });
    const suspended = await createEvent();
    await assert.rejects(deleteActivity(suspended.id, owner), blockedWith("EVENT_NOT_FOUND"));
    await db.business.update({ where: { id: business.id }, data: { operationalStatus: "ACTIVE" } });
    const draft = await createEvent("DRAFT");
    await deleteActivity(draft.id, owner, { draftOnly: true });
    assert.equal(await db.activity.count({ where: { id: draft.id } }), 0);
    assert.equal(await db.deletedEventPublication.count({ where: { id: draft.id } }), 0);
  } finally {
    await db.planItem.deleteMany({ where: { activityId: { in: ids } } });
    await db.idea.deleteMany({ where: { activityId: { in: ids } } });
    await db.boost.deleteMany({ where: { activityId: { in: ids } } });
    await db.userEvent.deleteMany({ where: { entityType: "EVENT", entityId: { in: ids } } });
    await db.searchDocument.deleteMany({ where: { entityType: "activity", entityId: { in: ids } } });
    await db.eventSeoDeletionReview.deleteMany({where:{activityId:{in:ids}}});
    await db.deletedEventUrl.deleteMany({ where: { activityId: { in: ids } } });
    await db.deletedEventPublication.deleteMany({ where: { id: { in: ids } } });
    await db.activity.deleteMany({ where: { id: { in: ids } } });
    await db.business.deleteMany({ where: { id: { in: [business.id, otherBusiness.id] } } });
    await db.user.deleteMany({ where: { id: { in: [owner.id, outsider.id] } } });
  }
});
