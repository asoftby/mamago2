import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { PrismaClient } from "@prisma/client";
import { loadBookableOfferIds } from "./bookableOffers.service";
import { isDeferredPublicFeatureEnabled } from "@/lib/config/publicReleaseScope";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl || !["127.0.0.1", "localhost"].includes(new URL(databaseUrl).hostname)) {
  throw new Error("bookable offers test requires a disposable localhost PostgreSQL DATABASE_URL");
}
const db = new PrismaClient({ datasourceUrl: databaseUrl });
const run = randomUUID().slice(0, 8);
const owner = `bo-${run}`;

after(async () => {
  await db.offer.deleteMany({ where: { title: { startsWith: `BO ${run}` } } });
  await db.place.deleteMany({ where: { createdByUserId: owner } });
  await db.business.deleteMany({ where: { ownerUserId: owner } });
  await db.user.deleteMany({ where: { id: owner } });
});

test("кнопка только при расписании, включённой заявке или ссылке организатора", async () => {
  await db.user.create({ data: { id: owner, email: `${owner}@example.test` } });
  const business = await db.business.create({ data: { name: `bo-${run}`, ownerUserId: owner } });
  const place = await db.place.create({ data: {
    title: `BO place ${run}`, shortDesc: "Test", createdByUserId: owner, ownerBusinessId: business.id,
    status: "PUBLISHED", activityTypes: [], ageTags: [], visitFormats: [],
  } });
  const offer = async (name: string, data: Record<string, unknown>) => (await db.offer.create({ data: {
    kind: "SERVICE", productType: "REGULAR_ACTIVITY", title: `BO ${run} ${name}`, placeId: place.id, status: "PUBLISHED", ...data,
  } })).id;
  const startAt = new Date(Date.now() + 86_400_000);
  const session = { sessions: { create: { startAt, endAt: new Date(startAt.getTime() + 3_600_000) } } };
  const empty = await offer("empty", { bookingEnabled: false, bookingMode: null });
  const slotsNoSchedule = await offer("slots", { bookingEnabled: true, bookingMode: "USE_PUBLICATION_SLOTS" });
  const request = await offer("request", { bookingEnabled: true, bookingMode: "REQUEST_ONLY" });
  const scheduled = await offer("scheduled", { bookingEnabled: false, bookingMode: null, ...session });
  const closed = await offer("closed", { bookingEnabled: true, bookingMode: "NONE", ...session });
  const external = await offer("external", { bookingMode: "EXTERNAL", offerBooking: { create: { externalUrl: "https://example.test/buy" } } });

  // Место без бизнеса: принять заявку некому, даже если расписание есть.
  const orphanPlace = await db.place.create({ data: {
    title: `BO orphan ${run}`, shortDesc: "Test", createdByUserId: owner,
    status: "PUBLISHED", activityTypes: [], ageTags: [], visitFormats: [],
  } });
  const orphan = await offer("orphan", { placeId: orphanPlace.id, bookingEnabled: true, bookingMode: "REQUEST_ONLY", ...session });

  // Праздник заказывают в конструкторе без настроек записи; торт как основа не подходит.
  const party = await offer("party", { productType: "PARTY_PACKAGE", bookingEnabled: false, bookingMode: null });
  const cake = await offer("cake", { productType: "PARTY_SERVICE", category: "CAKE", bookingEnabled: false, bookingMode: null });

  const bookable = await loadBookableOfferIds([empty, slotsNoSchedule, request, scheduled, closed, external, orphan, party, cake]);
  const builder = isDeferredPublicFeatureEnabled("birthdayBuilder") ? [party] : [];
  assert.deepEqual([...bookable].sort(), [request, scheduled, external, ...builder].sort());
});
