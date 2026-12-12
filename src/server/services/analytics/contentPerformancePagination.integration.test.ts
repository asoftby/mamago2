import assert from "node:assert/strict";
import test from "node:test";
import prisma from "@/lib/prisma";
import { getAnalyticsContentPerformance } from "./analyticsContentPerformance.service";
import type { AnalyticsOverviewFilters } from "@/lib/analytics/adminOverviewTypes";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl || !["localhost", "127.0.0.1"].includes(new URL(databaseUrl).hostname)) {
  throw new Error("Content performance tests require disposable localhost PostgreSQL");
}

test("all publication actions are paginated and sorted globally; totals are independent of page", async () => {
  const tag = "content-pagination-" + Date.now();
  const country = await prisma.country.findUniqueOrThrow({ where: { isoCode: "BY" } });
  const city = await prisma.city.create({ data: { name: tag, slug: tag, countryId: country.id } });
  const owner = await prisma.user.create({ data: { email: tag + "@example.invalid", role: "USER" } });
  const activityIds: string[] = [];
  try {
    const z = await prisma.activity.create({ data: { ownerUserId: owner.id, title: "Z publication", shortDesc: "fixture", type: "EVENT", scheduleMode: "ONE_TIME" } });
    activityIds.push(z.id);
    const a = await prisma.activity.create({ data: { ownerUserId: owner.id, title: "A publication", shortDesc: "fixture", type: "EVENT", scheduleMode: "ONE_TIME" } });
    activityIds.push(a.id);
    const filters: AnalyticsOverviewFilters = { dateRange: "7d", entity: "event", vertical: "all", city: city.slug, segment: "", childAgeBand: "" };
    const base = { entityType: "EVENT" as const, cityId: city.id, createdAt: new Date(Date.now() - 500) };
    const rows = Array.from({ length: 420 }, (_, i) => Array.from({ length: 40 }, () => ({
      ...base, entityId: tag + "-" + String(i).padStart(3, "0"), eventType: "CARD_VIEW" as const, vertical: "CITY" as const,
    }))).flat();
    for (let i = 0; i < rows.length; i += 1000) await prisma.userEvent.createMany({ data: rows.slice(i, i + 1000) });
    await prisma.userEvent.createMany({ data: [
      ...Array.from({ length: 12 }, () => ({ ...base, entityId: z.id, eventType: "CTA_CLICK" as const, vertical: "CITY" as const })),
      { ...base, entityId: a.id, eventType: "DETAIL_OPEN", vertical: "WEEKEND" },
      { ...base, entityId: a.id, eventType: "SAVE", vertical: "WEEKEND" },
      { ...base, entityId: a.id, eventType: "PAGE_VIEW" },
      { ...base, entityId: tag + "-page-only", eventType: "PAGE_VIEW" },
    ] });

    const started = performance.now();
    const ranked = await getAnalyticsContentPerformance(filters, { sortKey: "ctaClicks", pageSize: 5 });
    console.log("Synthetic query (16,814 publication actions, 422 entities):", Math.round(performance.now() - started), "ms");
    assert.equal(ranked.performanceTotal, 422);
    const unknownCity = await getAnalyticsContentPerformance({ ...filters, city: tag + "-unknown" });
    assert.equal(unknownCity.performanceTotal, 0);
    assert.equal(ranked.performanceTable.length, 5);
    assert.equal(ranked.performanceTable[0]?.entityId, z.id);
    assert.equal(ranked.performanceTable[0]?.views, 0);
    assert.equal(ranked.performanceTable[0]?.ctaClicks, 12);
    assert.equal(ranked.performanceTable[0]?.cityName, city.name);
    assert.equal(ranked.performanceTable[0]?.title, z.title);
    const totals = ranked.entityTypeComparison[0]!;
    assert.equal(totals.views, 420 * 40);
    assert.equal(totals.ctaClicks, 12);
    assert.equal(totals.opens, 1);
    assert.equal(totals.saves, 1);
    assert.equal(ranked.verticalComparison.find(r => r.key === "WEEKEND")?.saves, 1);
    const tail = await getAnalyticsContentPerformance(filters, { page: 17, pageSize: 25, sortKey: "views" });
    assert.equal(tail.performanceTotal, 422);
    assert.equal(tail.performanceTable.length, 22);
    assert.ok(tail.performanceTable.some(r => r.entityId === z.id));
    assert.deepEqual(tail.entityTypeComparison, ranked.entityTypeComparison);
    assert.deepEqual(tail.verticalComparison, ranked.verticalComparison);
    const beyond = await getAnalyticsContentPerformance(filters, { page: 18, pageSize: 25 });
    assert.equal(beyond.performanceTotal, 422);
    assert.deepEqual(beyond.performanceTable, []);
    const byRate = await getAnalyticsContentPerformance(filters, { sortKey: "saveRate", pageSize: 5 });
    assert.equal(byRate.performanceTable[0]?.entityId, a.id);
    assert.equal(byRate.performanceTable[0]?.saveRate, 1);
    assert.equal(byRate.performanceTable[1]?.saveRate, null);
    const ascRate = await getAnalyticsContentPerformance(filters, { sortKey: "saveRate", sortDir: "asc", pageSize: 5 });
    assert.equal(ascRate.performanceTable[0]?.entityId, a.id);
    assert.equal(ascRate.performanceTable[1]?.saveRate, null);
    const byTitle = await getAnalyticsContentPerformance(filters, { sortKey: "title", sortDir: "asc", pageSize: 5 });
    assert.equal(byTitle.performanceTable[0]?.entityId, a.id);
    const first = await getAnalyticsContentPerformance(filters, { pageSize: 25 });
    const second = await getAnalyticsContentPerformance(filters, { page: 2, pageSize: 25 });
    assert.equal(new Set([...first.performanceTable, ...second.performanceTable].map(r => r.entityId)).size, 50);
    const filtered = await getAnalyticsContentPerformance({ ...filters, vertical: "weekend" });
    assert.equal(filtered.performanceTotal, 1);
    assert.equal(filtered.performanceTable[0]?.entityId, a.id);
  } finally {
    await prisma.userEvent.deleteMany({ where: { cityId: city.id } });
    await prisma.activity.deleteMany({ where: { id: { in: activityIds } } });
    await prisma.user.delete({ where: { id: owner.id } });
    await prisma.city.delete({ where: { id: city.id } });
    await prisma.$disconnect();
  }
});
