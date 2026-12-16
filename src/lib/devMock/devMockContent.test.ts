/**
 * The DEV-only day-scenario mock catalog ("[MOCK]" titles, "mock-dsm-" slugs) must never reach
 * the day builder pool or public search, unless DAY_SCENARIO_INCLUDE_MOCKS=1 opts in.
 * Standalone places are never day builder candidates, even with mock opt-in.
 *
 * Pure part always runs; the DB part uses self-created fixtures on the local/CI PostgreSQL and
 * removes them afterwards.
 * Запуск: set -a; source .env; set +a; NODE_OPTIONS=--conditions=react-server npx tsx src/lib/devMock/devMockContent.test.ts
 */
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { prismaBase as prisma } from "@/lib/prisma";
import { INCLUDE_MOCK_CONTENT_ENV, isMockContent, notMockActivityWhere, notMockPlaceWhere } from "./devMockContent";
import { MOCK_SLUG_PREFIX, MOCK_TITLE_PREFIX } from "../../../scripts/ops/seed-day-scenario-mocks";
import { loadDayScenarioPool } from "@/server/services/dayScenarioEngine/pool";
import { GET as searchGET } from "@/app/api/search/route";
import { findCityBySlug } from "@/server/geo/findCityBySlug";
import { resolveTerritoryScope } from "@/server/territory/territoryScope";

function pure() {
  assert.equal(MOCK_SLUG_PREFIX, "mock-dsm-", "seed script re-exports the shared marker");
  assert.equal(MOCK_TITLE_PREFIX, "[MOCK]");
  assert.equal(isMockContent({ slug: "mock-dsm-park", title: "Парк" }), true);
  assert.equal(isMockContent({ slug: null, title: "[MOCK] Кафе" }), true);
  assert.equal(isMockContent({ slug: "park", title: "Парк [MOCK]" }), false);
  assert.equal(isMockContent({ slug: null, title: "Парк" }), false);
  assert.deepEqual(notMockActivityWhere({ [INCLUDE_MOCK_CONTENT_ENV]: "1" }), {});
  assert.deepEqual(notMockPlaceWhere({ [INCLUDE_MOCK_CONTENT_ENV]: "1" }), {});
  assert.notDeepEqual(notMockActivityWhere({}), {});
  assert.notDeepEqual(notMockPlaceWhere({ [INCLUDE_MOCK_CONTENT_ENV]: "true" }), {}, "only exactly \"1\" opts in");
}

function tomorrowMinsk(): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Minsk" }).format(new Date());
  const [y, m, d] = today.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + 1)).toISOString().slice(0, 10);
}

async function withDb() {
  const existing = await findCityBySlug("minsk", { onlyRealCities: true, select: { id: true } });
  let createdCityId: string | null = null;
  if (!existing) {
    const country = await prisma.country.findUnique({ where: { isoCode: "BY" }, select: { id: true } });
    assert.ok(country, "Belarus migration fixture must exist");
    createdCityId = (await prisma.city.create({ data: { name: "Минск", slug: "minsk", countryId: country.id, isActive: true } })).id;
  }
  const city = { id: existing?.id ?? createdCityId! };
  const marker = `nomock${Date.now()}`;
  const user = await prisma.user.create({ data: { email: `${marker}@example.invalid` } });
  // Event venues and public search fixtures use the city territory when available.
  const scope = await resolveTerritoryScope("minsk");
  const territoryId = scope
    ? ((await prisma.territory.findFirst({ where: { slug: "minsk", id: { in: [...scope.territoryIds] } }, select: { id: true } }))?.id ?? scope.territoryIds[0])
    : undefined;
  const base = { shortDesc: "test", status: "PUBLISHED" as const, createdByUserId: user.id, cityId: city.id, lat: 53.9006, lng: 27.559, ...(territoryId ? { territoryId } : {}) };
  const real = await prisma.place.create({ data: { ...base, title: `Реальный парк ${marker}`, slug: null } });
  const mockBySlug = await prisma.place.create({ data: { ...base, title: `Парк ${marker}`, slug: `${MOCK_SLUG_PREFIX}${marker}` } });
  const mockByTitle = await prisma.place.create({ data: { ...base, title: `${MOCK_TITLE_PREFIX} Кафе ${marker}`, slug: `cafe-${marker}` } });
  const date = tomorrowMinsk();
  const startsAt = new Date(`${date}T12:00:00+03:00`);
  const eventBase = { ownerUserId: user.id, cityId: city.id, placeId: real.id, shortDesc: "test", ageTags: [], type: "EVENT" as const, scheduleMode: "ALWAYS" as const, status: "PUBLISHED" as const, nextOccurrenceAt: startsAt, ...(territoryId ? { territoryId } : {}) };
  const realEvent = await prisma.activity.create({ data: { ...eventBase, title: `Реальное событие ${marker}`, slug: `event-${marker}` } });
  const mockEvent = await prisma.activity.create({ data: { ...eventBase, title: `Занятие ${marker}`, slug: `${MOCK_SLUG_PREFIX}ev-${marker}` } });
  const mockTitleEvent = await prisma.activity.create({ data: { ...eventBase, title: `${MOCK_TITLE_PREFIX} Занятие ${marker}`, slug: `mocktitle-${marker}` } });
  await prisma.activitySession.createMany({ data: [realEvent.id, mockEvent.id, mockTitleEvent.id].map(activityId => ({ activityId, startsAt })) });
  const docs = [
    { entityType: "place" as const, entityId: real.id },
    { entityType: "place" as const, entityId: mockBySlug.id },
    { entityType: "place" as const, entityId: mockByTitle.id },
    { entityType: "activity" as const, entityId: mockEvent.id },
    { entityType: "activity" as const, entityId: realEvent.id },
    { entityType: "activity" as const, entityId: mockTitleEvent.id },
  ];
  for (const doc of docs) {
    await prisma.searchDocument.create({ data: {
      ...doc, title: `${doc.entityType} ${marker}`, searchText: `${marker} ${doc.entityType}`,
      metaLine: "test fixture", urlPath: `/minsk/test/${doc.entityId}`, isPublished: true, boost: 1,
    } });
  }
  const prevFlag = process.env[INCLUDE_MOCK_CONTENT_ENV];
  try {
    delete process.env[INCLUDE_MOCK_CONTENT_ENV];
    const pool = await loadDayScenarioPool("minsk", date);
    const ids = new Set(pool.events.map((event) => event.activityId));
    assert.equal(pool.placeCount, 0);
    assert.ok(!ids.has(real.id), "standalone real place is not in the pool");
    assert.ok(ids.has(realEvent.id), "real scheduled event stays in the pool");
    assert.ok(!ids.has(mockEvent.id) && !ids.has(mockTitleEvent.id), "mock events are excluded by default");
    assert.ok(pool.events.every(event => event.kind === "event"));
    assert.ok(pool.events.find(event => event.activityId === realEvent.id)?.geo, "event retains its venue coordinates");
    assert.ok(!ids.has(mockBySlug.id), "slug-marked mock place is not in the pool");
    assert.ok(!ids.has(mockByTitle.id), "title-marked mock place is not in the pool");

    const res = await searchGET(new NextRequest(`http://localhost/api/search?q=${marker}&limit=20`));
    assert.equal(res.status, 200);
    const found = new Set(((await res.json()) as { results: { id?: string; entityId?: string; urlPath?: string; url?: string }[] }).results
      .map((r) => JSON.stringify(r)));
    const hit = (id: string) => [...found].some((r) => r.includes(id));
    assert.ok(hit(real.id), "real place is found by search");
    assert.ok(!hit(mockBySlug.id) && !hit(mockByTitle.id), "mock places are not found by search");
    assert.ok(hit(realEvent.id), "real event is found by search");
    assert.ok(!hit(mockEvent.id) && !hit(mockTitleEvent.id), "mock events are not found by search");

    process.env[INCLUDE_MOCK_CONTENT_ENV] = "1";
    const optIn = await loadDayScenarioPool("minsk", date);
    const optInIds = new Set(optIn.events.map((event) => event.activityId));
    assert.equal(optIn.placeCount, 0);
    assert.ok([real.id, mockBySlug.id, mockByTitle.id].every(id => !optInIds.has(id)), "mock opt-in never reintroduces standalone places");
    assert.ok([realEvent.id, mockEvent.id, mockTitleEvent.id].every(id => optInIds.has(id)), "mock opt-in includes scheduled mock events");
    assert.ok(optIn.events.every(event => event.kind === "event"));
  } finally {
    if (prevFlag === undefined) delete process.env[INCLUDE_MOCK_CONTENT_ENV];
    else process.env[INCLUDE_MOCK_CONTENT_ENV] = prevFlag;
    await prisma.searchDocument.deleteMany({ where: { entityId: { in: docs.map((d) => d.entityId) } } });
    await prisma.searchQueryLog.deleteMany({ where: { query: { contains: marker } } }).catch(() => undefined);
    await prisma.activity.deleteMany({ where: { id: { in: [realEvent.id, mockEvent.id, mockTitleEvent.id] } } });
    await prisma.place.deleteMany({ where: { id: { in: [real.id, mockBySlug.id, mockByTitle.id] } } });
    await prisma.user.delete({ where: { id: user.id } });
    if (createdCityId) await prisma.city.delete({ where: { id: createdCityId } });
  }
}

async function main() {
  pure();
  if (!process.env.DATABASE_URL) {
    console.log("devMockContent: DATABASE_URL not set, DB part skipped");
    return;
  }
  await withDb();
  console.log("devMockContent: ok");
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
