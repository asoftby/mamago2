import assert from "node:assert/strict";
import test from "node:test";
import prisma from "@/lib/prisma";
import { businessOwnsPublication } from "../business/businessAnalyticsAccess";
import { getBusinessPublicationsPerformance } from "../business/businessWorkspace.service";
import { businessPublicationDayRange, minskDateKey } from "@/lib/business/publicationAnalyticsRange";
import { getAnalyticsContentPerformance } from "./analyticsContentPerformance.service";
import { getPublicationReport, resolveReportPublication } from "./publicationReport.service";
import { getPublicationPromotionPeriods } from "../promotion/boostPerformance.service";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl || !["localhost", "127.0.0.1"].includes(new URL(databaseUrl).hostname)) {
  throw new Error("Publication report tests require disposable localhost PostgreSQL");
}

test("staff and business reports match list, daily, CTA and booking metrics; archives stay readable and reassigned publications are private", async () => {
  const tag = "publication-report-" + Date.now();
  const ids = { users: [] as string[], businesses: [] as string[], activities: [] as string[], places: [] as string[], offers: [] as string[] };
  const sessionId = tag + "-staff-session";
  const range = businessPublicationDayRange("today");
  try {
    const owner = await prisma.user.create({ data: { email: tag + "-owner@example.invalid", role: "USER" } });
    ids.users.push(owner.id);
    const foreign = await prisma.user.create({ data: { email: tag + "-foreign@example.invalid", role: "USER" } });
    ids.users.push(foreign.id);
    const staff = await prisma.user.create({ data: { email: tag + "-staff@example.invalid", role: "ADMIN" } });
    ids.users.push(staff.id);
    const business = await prisma.business.create({ data: { name: tag, ownerUserId: owner.id, status: "APPROVED" } });
    ids.businesses.push(business.id);
    const otherBusiness = await prisma.business.create({ data: { name: tag + "-foreign", ownerUserId: foreign.id, status: "APPROVED" } });
    ids.businesses.push(otherBusiness.id);
    const event = await prisma.activity.create({ data: { ownerUserId: owner.id, businessId: business.id, title: tag, shortDesc: "fixture", type: "EVENT", scheduleMode: "ONE_TIME" } });
    ids.activities.push(event.id);
    const reassigned = await prisma.activity.create({ data: { ownerUserId: owner.id, businessId: otherBusiness.id, title: tag + "-reassigned", shortDesc: "fixture", type: "EVENT", scheduleMode: "ONE_TIME" } });
    ids.activities.push(reassigned.id);
    const place = await prisma.place.create({ data: { title: tag, shortDesc: "fixture", status: "PUBLISHED", ownerBusinessId: business.id, createdByUserId: owner.id, locationSource: "MANUAL", archivedAt: range.end } });
    ids.places.push(place.id);
    const offer = await prisma.offer.create({ data: { placeId: place.id, kind: "SERVICE", title: tag, status: "DRAFT", archivedAt: range.end } });
    ids.offers.push(offer.id);
    const access = { userId: owner.id, businessId: business.id };
    assert.equal(await businessOwnsPublication({ ...access, entityType: "EVENT", entityId: event.id }), true);
    assert.equal(await businessOwnsPublication({ ...access, entityType: "EVENT", entityId: reassigned.id }), false);
    assert.equal(await businessOwnsPublication({ ...access, entityType: "PLACE", entityId: place.id }), true);
    assert.equal(await businessOwnsPublication({ ...access, entityType: "OFFER", entityId: offer.id }), true);
    assert.equal(await businessOwnsPublication({ ...access, entityType: "ARTICLE", entityId: event.id }), false);
    assert.equal(await resolveReportPublication("EVENT", tag + "-missing"), null);

    const base = { entityType: "EVENT" as const, entityId: event.id, createdAt: range.start };
    await prisma.userEvent.createMany({ data: [
      ...(["CARD_VIEW", "DETAIL_OPEN", "SAVE", "PLAN_ADD", "CTA_CLICK", "PAGE_VIEW"] as const).map(eventType => ({ ...base, eventType })),
      { ...base, eventType: "CTA_CLICK", userId: staff.id, sessionId },
      { ...base, eventType: "CARD_VIEW", sessionId },
      { ...base, eventType: "DETAIL_OPEN", createdAt: new Date(range.start.getTime() - 1) },
      { entityType: "EVENT", entityId: reassigned.id, eventType: "CARD_VIEW", createdAt: range.start },
    ] });
    await prisma.bookingRequest.createMany({ data: [
      { businessId: business.id, activityId: event.id, publicationType: "EVENT", customerName: "Fixture", customerPhone: "+375291110000", createdAt: range.start, status: "CONFIRMED" },
      { businessId: business.id, activityId: event.id, publicationType: "EVENT", customerName: "Fixture", customerPhone: "+375291110000", createdAt: range.start, status: "NEW", source: "MANUAL", manualRequestKey: tag, manualRequestHash: tag },
    ] });

    const publication = await resolveReportPublication("EVENT", event.id);
    assert.deepEqual(publication, { businessId: business.id });
    const businessReport = await getPublicationReport({ entityType: "EVENT", entityId: event.id, businessId: business.id, range });
    const staffReport = await getPublicationReport({ entityType: "EVENT", entityId: event.id, businessId: publication!.businessId, range });
    assert.deepEqual(staffReport, businessReport);
    assert.deepEqual(businessReport.metrics, { impressions: 1, opens: 1, saves: 1, planAdds: 1, ctaClicks: 1 });
    assert.deepEqual(businessReport.daily, [{ day: minskDateKey(range.start), ...businessReport.metrics }]);
    assert.equal(businessReport.ctaBreakdown.reduce((sum, row) => sum + row.count, 0), 1);
    assert.deepEqual(businessReport.bookings, { requests: 1, confirmed: 1, completed: 0 });
    const list = await getBusinessPublicationsPerformance({ ...access, dateRange: range });
    assert.deepEqual(list.find(row => row.entityId === event.id)?.metrics, { views: 1, opens: 1, saves: 1, planAdds: 1, ctaClicks: 1 });
    const adminList = await getAnalyticsContentPerformance({ dateRange: "today", entity: "event", vertical: "all", city: "", segment: "", childAgeBand: "" }, { pageSize: 100 });
    const adminRow = adminList.performanceTable.find(row => row.entityId === event.id);
    assert.ok(adminRow);
    const { views, opens, saves, planAdds, ctaClicks } = adminRow;
    assert.deepEqual({ views, opens, saves, planAdds, ctaClicks }, list.find(row => row.entityId === event.id)?.metrics);

    assert.ok(!list.some(row => row.entityId === reassigned.id));
    assert.equal(list.find(row => row.entityId === place.id)?.status, "ARCHIVED");
    assert.equal(list.find(row => row.entityId === offer.id)?.status, "ARCHIVED");
    const zero = await getPublicationReport({ entityType: "PLACE", entityId: place.id, businessId: business.id, range });
    assert.deepEqual(zero.metrics, { impressions: 0, opens: 0, saves: 0, planAdds: 0, ctaClicks: 0 });

    const boostEnd = new Date(range.start.getTime() + 86400000);
    await prisma.boost.create({ data: { activityId: event.id, businessId: business.id, startAt: range.start, endAt: boostEnd, durationDays: 1 } });
    const boost = await getPublicationPromotionPeriods({ entityType: "EVENT", entityId: event.id, businessId: business.id, now: boostEnd });
    assert.equal(boost.periods.length, 1);
    assert.equal(boost.periods[0]?.metrics.views, 1);
    assert.equal(boost.periods[0]?.metrics.ctaClicks, 1);
  } finally {
    await prisma.bookingRequest.deleteMany({ where: { activityId: { in: ids.activities } } });
    await prisma.boost.deleteMany({ where: { activityId: { in: ids.activities } } });
    await prisma.userEvent.deleteMany({ where: { entityId: { in: ids.activities } } });
    await prisma.offer.deleteMany({ where: { id: { in: ids.offers } } });
    await prisma.place.deleteMany({ where: { id: { in: ids.places } } });
    await prisma.activity.deleteMany({ where: { id: { in: ids.activities } } });
    await prisma.business.deleteMany({ where: { id: { in: ids.businesses } } });
    await prisma.user.deleteMany({ where: { id: { in: ids.users } } });
    await prisma.$disconnect();
  }
});
