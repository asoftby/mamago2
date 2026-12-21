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
  try {
    const places = await Promise.all([1, 2].map(n => db.place.create({ data: {
      title: "Synthetic quota " + n, shortDesc: "fixture", status: "PUBLISHED",
      createdByUserId: user.id, ownerBusinessId: business.id, locationSource: "MANUAL",
    } })));
    const offers = await Promise.all(places.map(place => db.offer.create({ data: {
      title: "Synthetic offer", kind: "SERVICE", status: "DRAFT", placeId: place.id,
    } })));
    const publish = (offer: typeof offers[number]) => db.$transaction(async tx => {
      await assertOfferPublicationQuota(tx, offer.placeId, offer.id);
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
    await assert.rejects(db.$transaction(tx => assertOfferPublicationQuota(tx, winner.placeId, winner.id)), OfferPublicationQuotaError);
    await db.businessServicePlacement.create({ data: { businessId: business.id, entityType: "OFFER", entityId: winner.id, startsAt: new Date(Date.now() - 60000), endsAt: new Date(Date.now() + 60000) } });
    await db.$transaction(async tx => {
      await assertOfferPublicationQuota(tx, winner.placeId, winner.id);
      await tx.offer.update({ where: { id: winner.id }, data: { archivedAt: null } });
    });
    assert.equal(await db.offer.count({ where: { placeId: { in: places.map(p => p.id) }, status: "PUBLISHED", archivedAt: null } }), 2);
  } finally {
    await db.businessServicePlacement.deleteMany({ where: { businessId: business.id } });
    await db.offer.deleteMany({ where: { place: { ownerBusinessId: business.id } } });
    await db.place.deleteMany({ where: { ownerBusinessId: business.id } });
    await db.business.delete({ where: { id: business.id } });
    await db.user.delete({ where: { id: user.id } });
    await db.$disconnect();
  }
});
