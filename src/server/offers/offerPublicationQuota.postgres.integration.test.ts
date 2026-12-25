import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { prismaBase as db } from "@/lib/prisma";
import { assertOfferPublicationQuota, OfferPublicationQuotaError } from "./offerPublicationQuota";

test("one free slot across places, serialized publication, archive and paid exception", async () => {
  const url = new URL(process.env.DATABASE_URL ?? "");
  assert.equal(process.env.APP_ENV, "test");
  assert.ok(["localhost", "127.0.0.1"].includes(url.hostname));
  assert.equal(url.pathname, "/billing_test");
  const user = await db.user.create({ data: { email: randomUUID() + "@example.test" } });
  const business = await db.business.create({ data: { ownerUserId: user.id, name: "Synthetic quota" } });
  const planIds: string[] = [];
  try {
    const places = await Promise.all([1, 2].map(n => db.place.create({ data: {
      title: "Synthetic quota " + n, shortDesc: "fixture", status: "PUBLISHED",
      createdByUserId: user.id, ownerBusinessId: business.id, locationSource: "MANUAL",
    } })));
    const offers = await Promise.all(places.map(place => db.offer.create({ data: {
      title: "Synthetic offer", kind: "SERVICE", status: "DRAFT", placeId: place.id,
    } })));
    const publish = (offer: typeof offers[number]) => db.$transaction(async tx => {
      await assertOfferPublicationQuota(tx, offer, offer.id);
      await tx.offer.update({ where: { id: offer.id }, data: { status: "PUBLISHED" } });
    });
    const results = await Promise.allSettled(offers.map(publish));
    assert.equal(results.filter(r => r.status === "fulfilled").length, 1);
    const rejected = results.find(r => r.status === "rejected");
    assert.ok(rejected?.status === "rejected" && rejected.reason instanceof OfferPublicationQuotaError);
    const winner = offers[results.findIndex(r => r.status === "fulfilled")];
    const loser = offers.find(o => o.id !== winner.id)!;
    await assert.rejects(publish(loser), OfferPublicationQuotaError);
    await db.offer.update({ where: { id: winner.id }, data: { archivedAt: new Date() } });
    await publish(loser);
    await assert.rejects(db.$transaction(tx => assertOfferPublicationQuota(tx, winner, winner.id)), OfferPublicationQuotaError);
    await db.businessServicePlacement.create({ data: { businessId: business.id, entityType: "OFFER", entityId: winner.id, startsAt: new Date(Date.now() - 60000), endsAt: new Date(Date.now() + 60000) } });
    await db.$transaction(async tx => {
      await assertOfferPublicationQuota(tx, winner, winner.id);
      await tx.offer.update({ where: { id: winner.id }, data: { archivedAt: null } });
    });
    assert.equal(await db.offer.count({ where: { placeId: { in: places.map(p => p.id) }, status: "PUBLISHED", archivedAt: null } }), 2);

    // An online-only class without a Place uses the same free slot of its business.
    const online = { placeId: null, ownerBusinessId: business.id };
    const check = () => db.$transaction(tx => assertOfferPublicationQuota(tx, online));
    await assert.rejects(check(), OfferPublicationQuotaError);

    const period = { startsAt: new Date(Date.now() - 60000), endsAt: new Date(Date.now() + 60000) };
    const addPlan = async (maxOffers: number) => {
      const plan = await db.plan.create({ data: { code: randomUUID(), name: "Synthetic", price: 1, interval: "MONTH", maxOffers } });
      planIds.push(plan.id);
      return db.businessPlacement.create({ data: { businessId: business.id, planId: plan.id, sourceType: "SUBSCRIPTION", ...period } });
    };
    const limited = await addPlan(1);
    await assert.rejects(check(), OfferPublicationQuotaError, "a plan with a limit of one keeps it");
    await db.businessPlacement.delete({ where: { id: limited.id } });
    await addPlan(0);
    await check(); // 0 in a paid plan means no limit
  } finally {
    await db.businessPlacement.deleteMany({ where: { businessId: business.id } });
    await db.plan.deleteMany({ where: { id: { in: planIds } } });
    await db.businessServicePlacement.deleteMany({ where: { businessId: business.id } });
    await db.offer.deleteMany({ where: { place: { ownerBusinessId: business.id } } });
    await db.place.deleteMany({ where: { ownerBusinessId: business.id } });
    await db.business.delete({ where: { id: business.id } });
    await db.user.delete({ where: { id: user.id } });
    await db.$disconnect();
  }
});
