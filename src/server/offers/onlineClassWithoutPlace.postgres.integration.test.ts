import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { PrismaClient, type Prisma } from "@prisma/client";
import { isOfferPubliclyVisible } from "@/lib/offers/offerVisibility";
import { canManagePlaceAsync } from "@/lib/auth/placeAccess";
import { offerAccessTarget } from "@/lib/offers/offerOwner";
import { buildClassesDiscoveryWhere } from "@/server/discovery/classesDiscoveryFeed";
import { loadClassCard } from "@/server/offers/classCard.service";
import { applyOfferSchedule } from "@/server/offers/offerSchedule.service";
import { getPublicPublishedOfferWhere } from "@/server/public/publicContentVisibility";
import { createPublicClassRequest } from "@/server/services/booking/booking.service";
import { approveOffer, submitOfferForModeration } from "@/server/services/moderation.service";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl || !["127.0.0.1", "localhost"].includes(new URL(databaseUrl).hostname)) {
  throw new Error("online class tests require a disposable localhost PostgreSQL DATABASE_URL");
}
process.env.APP_ENV = "test";
const db = new PrismaClient({ datasourceUrl: databaseUrl });
const run = randomUUID().slice(0, 8);
const [owner, stranger, moderator] = ["owner", "stranger", "moderator"].map((name) => `ow-${name}-${run}`);
let businessId = "", strangerBusinessId = "";
const created: string[] = [];

const createClass = async (extra: Partial<Prisma.OfferUncheckedCreateInput> = {}) => {
  const row = await db.offer.create({ data: {
    kind: "SERVICE", productType: "REGULAR_ACTIVITY", classFormat: "ONLINE", title: `Online ${run}`, status: "PUBLISHED",
    ownerBusinessId: businessId, bookingEnabled: true, bookingMode: "REQUEST_ONLY", ...extra,
  } });
  created.push(row.id);
  return row;
};
const visibility = (id: string) => db.offer.findUniqueOrThrow({ where: { id }, select: {
  status: true, archivedAt: true, productType: true, classFormat: true,
  ownerBusiness: { select: { operationalStatus: true } },
  place: { select: { status: true, archivedAt: true, ownerBusiness: { select: { operationalStatus: true } } } },
} });
/** The SQL rule and the page rule must agree. */
const publiclyVisible = async (id: string) => {
  const sql = await db.offer.count({ where: { id, ...getPublicPublishedOfferWhere() } }) === 1;
  assert.equal(isOfferPubliclyVisible(await visibility(id)), sql, "page and SQL visibility must match");
  return sql;
};

before(async () => {
  await db.user.createMany({ data: [
    { id: owner, email: `${owner}@example.test`, role: "BUSINESS_OWNER" },
    { id: stranger, email: `${stranger}@example.test`, role: "BUSINESS_OWNER" },
    { id: moderator, email: `${moderator}@example.test`, role: "MODERATOR" },
  ] });
  businessId = (await db.business.create({ data: { name: `ow-${run}`, ownerUserId: owner } })).id;
  strangerBusinessId = (await db.business.create({ data: { name: `ow-other-${run}`, ownerUserId: stranger } })).id;
  await db.businessMember.createMany({ data: [
    { businessId, userId: owner, role: "OWNER" }, { businessId: strangerBusinessId, userId: stranger, role: "OWNER" },
  ] });
});

after(async () => {
  await db.bookingRequest.deleteMany({ where: { offerId: { in: created } } });
  await db.offer.deleteMany({ where: { id: { in: created } } });
  await db.business.deleteMany({ where: { id: { in: [businessId, strangerBusinessId] } } });
  await db.user.deleteMany({ where: { id: { in: [owner, stranger, moderator] } } });
  await db.$disconnect();
});

test("без места публично видно только занятие целиком онлайн активного бизнеса", async () => {
  assert.equal(await publiclyVisible((await createClass()).id), true);
  assert.equal(await publiclyVisible((await createClass({ productType: "ONE_TIME_ACTIVITY" })).id), true);
  assert.equal(await publiclyVisible((await createClass({ classFormat: "HYBRID" })).id), false);
  assert.equal(await publiclyVisible((await createClass({ classFormat: "OFFLINE" })).id), false);
  assert.equal(await publiclyVisible((await createClass({ classFormat: null })).id), false);
  assert.equal(await publiclyVisible((await createClass({ ownerBusinessId: null })).id), false);
  assert.equal(await publiclyVisible((await createClass({ status: "DRAFT" })).id), false);

  const offer = await createClass();
  await db.business.update({ where: { id: businessId }, data: { operationalStatus: "DISABLED" } });
  assert.equal(await publiclyVisible(offer.id), false);
  await db.business.update({ where: { id: businessId }, data: { operationalStatus: "ACTIVE" } });
});

test("занятие попадает в каталог любого города, но не в счётчик города", async () => {
  const offer = await createClass();
  const where = (localOnly: boolean) => buildClassesDiscoveryWhere({
    publicWhereParts: getPublicPublishedOfferWhere().AND as Prisma.OfferWhereInput[],
    cityId: `any-city-${run}`, targetRegionId: null, chipSlug: null, now: new Date(), free: false, priceMax: null, localOnly,
  });
  assert.equal(await db.offer.count({ where: { AND: [{ id: offer.id }, where(false)] } }), 1);
  assert.equal(await db.offer.count({ where: { AND: [{ id: offer.id }, where(true)] } }), 0);
});

test("редактировать может только бизнес-владелец", async () => {
  const offer = { ...(await createClass()), place: null };
  assert.equal(await canManagePlaceAsync({ id: owner, role: "BUSINESS_OWNER" }, offerAccessTarget(offer)), true);
  assert.equal(await canManagePlaceAsync({ id: stranger, role: "BUSINESS_OWNER" }, offerAccessTarget(offer)), false);
  assert.equal(await canManagePlaceAsync({ id: owner, role: "BUSINESS_OWNER" }, offerAccessTarget({ ...offer, ownerBusinessId: null })), false);
});

test("модерация пропускает онлайн без места и не пропускает офлайн", async () => {
  // The free plan allows one published offer, so the offers of the tests above must not count here.
  await db.offer.updateMany({ where: { id: { in: created } }, data: { archivedAt: new Date() } });
  const online = await createClass({ status: "DRAFT" });
  await assert.rejects(submitOfferForModeration(online.id, { type: "OWNER", userId: stranger }));
  await submitOfferForModeration(online.id, { type: "OWNER", userId: owner });
  await approveOffer(online.id, moderator);
  assert.equal(await publiclyVisible(online.id), true);

  const offline = await createClass({ status: "DRAFT", classFormat: "OFFLINE" });
  await assert.rejects(submitOfferForModeration(offline.id, { type: "OWNER", userId: owner }), /Place/);
  await db.offer.update({ where: { id: offline.id }, data: { status: "PENDING" } });
  await assert.rejects(approveOffer(offline.id, moderator), /Place/);
});

test("заявка на занятие без места приходит бизнесу-владельцу", async () => {
  const offer = await createClass();
  const group = await db.offerClassGroup.create({ data: { offerId: offer.id, title: "Малыши", position: 0 } });
  assert.equal((await loadClassCard(offer.id))?.action, "REQUEST");
  const result = await createPublicClassRequest({
    offerId: offer.id, classGroupId: group.id, classTariffId: null, childId: null, childAge: 6, childName: "Лев", userId: null,
    customerName: "Мария", customerPhone: "+375291234567", idempotencyKey: randomUUID(),
  });
  const saved = await db.bookingRequest.findUniqueOrThrow({ where: { id: result.bookingId } });
  assert.deepEqual([saved.businessId, saved.status], [businessId, "NEW"]);
});

test("запись на время без места не включается", async () => {
  const offer = await createClass({ status: "DRAFT" });
  await assert.rejects(
    db.$transaction((tx) => applyOfferSchedule({
      db: tx, offerId: offer.id, input: { bookingMethod: "USE_PUBLICATION_SLOTS" }, externalUrlNeedsModeration: false,
    })),
    /выберите место/,
  );
});
