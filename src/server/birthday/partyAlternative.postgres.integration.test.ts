/**
 * Real PostgreSQL: after a refusal the parent picks ONE other performer.
 *
 * DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5434/mamago_birthday_it \
 *   NODE_OPTIONS=--conditions=react-server pnpm exec tsx \
 *   src/server/birthday/partyAlternative.postgres.integration.test.ts
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { PrismaClient } from "@prisma/client";
import { PartyApiError } from "./partyDraft.validation";
import { choosePartyAlternative } from "./partyAlternative.service";

const url = new URL(process.env.DATABASE_URL ?? "http://invalid");
if (!["localhost", "127.0.0.1"].includes(url.hostname) || url.port !== "5434" ||
    url.pathname !== "/mamago_birthday_it") {
  throw new Error("Party integration only permits localhost:5434/mamago_birthday_it");
}

const db = new PrismaClient();
after(async () => db.$disconnect());
const eventDate = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(),
  new Date().getUTCDate() + 10));
const isPartyError = (status: number) => (error: unknown) =>
  error instanceof PartyApiError && error.status === status;

async function fixture() {
  const run = randomUUID().slice(0, 9);
  const country = await db.country.upsert({
    where: { slug: "belarus" }, update: { isActive: true, isoCode: "BY" },
    create: { name: "Belarus", slug: "belarus", isoCode: "BY", isActive: true },
  });
  const city = await db.city.upsert({
    where: { countryId_slug: { countryId: country.id, slug: "minsk" } },
    update: { isActive: true, isLegacyNonCity: false },
    create: { name: "Минск", slug: "minsk", countryId: country.id, isActive: true },
  });
  const owner = await db.user.create({ data: { email: `alt-owner-${run}@example.test` } });
  const parent = await db.user.create({ data: { email: `alt-parent-${run}@example.test` } });
  const stranger = await db.user.create({ data: { email: `alt-stranger-${run}@example.test` } });
  const business = await db.business.create({
    data: { name: `Alt business ${run}`, ownerUserId: owner.id, operationalStatus: "ACTIVE" },
  });
  const owner2 = await db.user.create({ data: { email: `alt-owner2-${run}@example.test` } });
  const business2 = await db.business.create({
    data: { name: `Alt business 2 ${run}`, ownerUserId: owner2.id, operationalStatus: "ACTIVE" },
  });
  const place = await db.place.create({
    data: {
      title: `Alt hall ${run}`, shortDesc: "Disposable integration fixture",
      status: "PUBLISHED", cityId: city.id, ownerBusinessId: business.id,
      createdByUserId: owner.id, activityTypes: [], ageTags: [], visitFormats: [],
    },
  });
  const place2 = await db.place.create({
    data: {
      title: `Alt hall 2 ${run}`, shortDesc: "Disposable integration fixture",
      status: "PUBLISHED", cityId: city.id, ownerBusinessId: business2.id,
      createdByUserId: owner2.id, activityTypes: [], ageTags: [], visitFormats: [],
    },
  });
  const offerAt = (placeId: string, category: "VENUE" | "PHOTO") => db.offer.create({
    data: {
      title: `Alt ${category} ${run}`, kind: "SERVICE", productType: "PARTY_SERVICE",
      category, placeId, status: "PUBLISHED", priceFrom: 300, priceMode: "FROM", currency: "BYN",
      placements: { create: { key: "BIRTHDAY", status: "APPROVED" } },
    },
  });
  const offer = (category: "VENUE" | "PHOTO") => db.offer.create({
    data: {
      title: `Alt ${category} ${run}`, kind: "SERVICE", productType: "PARTY_SERVICE",
      category, placeId: place.id, status: "PUBLISHED",
      placements: { create: { key: "BIRTHDAY", status: "APPROVED" } },
    },
  });
  const venue = await offer("VENUE");
  const photo = await offer("PHOTO");
  const venue2 = await offerAt(place2.id, "VENUE");
  const photo2 = await offerAt(place2.id, "PHOTO");

  /** A party whose item was declined: the anchor (NEEDS_ALTERNATIVE) or a photo add-on after confirmation. */
  async function declined(which: "ANCHOR" | "ADDON") {
    const order = await db.partyOrder.create({
      data: {
        ownerUserId: parent.id, citySlug: "minsk", venueMode: "VENUE",
        status: which === "ANCHOR" ? "NEEDS_ALTERNATIVE" : "ANCHOR_CONFIRMED", version: 3,
        eventDate, timeFrom: "10:00", timeTo: "12:00", childrenCount: 8, adultsCount: 2,
      },
    });
    const anchor = await db.partyOrderItem.create({
      data: { partyOrderId: order.id, category: "VENUE", role: "ANCHOR", offerId: venue.id,
        businessId: business.id, status: which === "ANCHOR" ? "DECLINED" : "CONFIRMED" },
    });
    const addon = await db.partyOrderItem.create({
      data: { partyOrderId: order.id, category: "PHOTO", role: "STANDALONE", offerId: photo.id,
        businessId: business.id, status: which === "ADDON" ? "DECLINED" : "PLANNED", position: 1 },
    });
    const target = which === "ANCHOR" ? anchor : addon;
    await db.bookingRequest.create({
      data: {
        businessId: business.id, userId: parent.id, publicationType: "OFFER",
        offerId: which === "ANCHOR" ? venue.id : photo.id, kind: "PARTY", partyOrderItemId: target.id,
        status: "CANCELLED", partyStage: "DECLINED", partyCloseReason: "BUSINESS_DECLINED",
        requestedDate: eventDate, requestedTime: "10:00", customerName: null, customerPhone: null,
      },
    });
    return { order, anchor, addon, target };
  }
  return { parent, stranger, venue, photo, venue2, photo2, business2, declined };
}

test("a declined anchor is replaced by exactly one request to the chosen venue", async () => {
  const ctx = await fixture();
  const { order, target } = await ctx.declined("ANCHOR");
  const call = (patch: Partial<Parameters<typeof choosePartyAlternative>[0]> = {}) => choosePartyAlternative({
    ownerUserId: ctx.parent.id, partyId: order.id, itemId: target.id,
    offerId: ctx.venue2.id, expectedVersion: order.version, ...patch,
  });
  await assert.rejects(call({ ownerUserId: ctx.stranger.id }), isPartyError(404));
  // The business that already declined cannot be asked again, and the category must match.
  await assert.rejects(call({ offerId: ctx.venue.id }), isPartyError(422));
  await assert.rejects(call({ offerId: ctx.photo2.id }), isPartyError(422));

  const result = await call();
  assert.equal(result.alreadyRequested, false);
  const replay = await call();
  assert.equal(replay.alreadyRequested, true);
  assert.equal(replay.request.id, result.request.id);

  const after = await db.partyOrder.findUniqueOrThrow({ where: { id: order.id } });
  assert.deepEqual({ status: after.status, version: after.version }, { status: "ANCHOR_PENDING", version: order.version + 1 });
  const item = await db.partyOrderItem.findUniqueOrThrow({ where: { id: target.id } });
  assert.deepEqual({ offerId: item.offerId, businessId: item.businessId, status: item.status },
    { offerId: ctx.venue2.id, businessId: ctx.business2.id, status: "REQUESTED" });
  const open = await db.bookingRequest.findMany({ where: { partyOrderItemId: target.id, partyStage: "SENT" } });
  assert.equal(open.length, 1);
  assert.ok(open[0].responseDueAt);
  assert.equal(await db.partyOutbox.count({ where: { aggregateId: open[0].id, eventType: "PARTY_REQUEST_SENT" } }), 1);
  // While the new performer answers, no further replacement is possible.
  await assert.rejects(call({ expectedVersion: after.version, offerId: ctx.venue2.id }), isPartyError(409));
});

test("a declined add-on after confirmation is re-requested; the confirmed anchor is untouched", async () => {
  const ctx = await fixture();
  const { order, anchor, target } = await ctx.declined("ADDON");
  await choosePartyAlternative({ ownerUserId: ctx.parent.id, partyId: order.id, itemId: target.id,
    offerId: ctx.photo2.id, expectedVersion: order.version });
  assert.equal((await db.partyOrder.findUniqueOrThrow({ where: { id: order.id } })).status, "ANCHOR_CONFIRMED");
  assert.equal((await db.partyOrderItem.findUniqueOrThrow({ where: { id: anchor.id } })).status, "CONFIRMED");
  assert.equal((await db.partyOrderItem.findUniqueOrThrow({ where: { id: target.id } })).status, "REQUESTED");
  // A confirmed item cannot be replaced.
  const fresh = await db.partyOrder.findUniqueOrThrow({ where: { id: order.id } });
  await assert.rejects(choosePartyAlternative({ ownerUserId: ctx.parent.id, partyId: order.id, itemId: anchor.id,
    offerId: ctx.venue2.id, expectedVersion: fresh.version }), isPartyError(409));
});

test("nobody waits on or takes locks of a party that is not theirs (LX-14)", async () => {
  const ctx = await fixture();
  const { order, target } = await ctx.declined("ANCHOR");
  const own = await db.partyOrder.create({
    data: { ownerUserId: ctx.stranger.id, citySlug: "minsk", venueMode: "VENUE", status: "DRAFT", version: 1 },
  });
  let release!: () => void;
  const released = new Promise<void>((resolve) => { release = resolve; });
  let locked!: () => void;
  const isLocked = new Promise<void>((resolve) => { locked = resolve; });
  const holder = db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "BookingRequest" WHERE "partyOrderItemId" = ${target.id} FOR UPDATE`;
    await tx.$queryRaw`SELECT "id" FROM "PartyOrder" WHERE "id" = ${order.id} FOR UPDATE`;
    locked();
    await released;
  }, { timeout: 20_000 });
  await isLocked;
  try {
    // A foreign party, and a foreign item addressed through the caller's own party.
    for (const partyId of [order.id, own.id]) {
      const attempt = choosePartyAlternative({ ownerUserId: ctx.stranger.id, partyId, itemId: target.id,
        offerId: ctx.venue2.id, expectedVersion: 1 })
        .then(() => "accepted", (error) => isPartyError(404)(error) ? "404" : String(error));
      const outcome = await Promise.race([
        attempt, new Promise((resolve) => setTimeout(() => resolve("blocked"), 3_000)),
      ]);
      assert.equal(outcome, "404", "a stranger must get 404 without waiting on the owner's locks");
    }
  } finally {
    release();
    await holder;
  }
});

test("a lost package is replaced by another package; the confirmed photographer stays (J, F)", async () => {
  const ctx = await fixture();
  const run = randomUUID().slice(0, 9);
  const place1 = await db.place.findFirstOrThrow({ where: { offers: { some: { id: ctx.venue.id } } } });
  const business1 = place1.ownerBusinessId!;
  const place2 = await db.place.create({
    data: { title: `Pkg hall ${run}`, shortDesc: "fixture", status: "PUBLISHED", cityId: place1.cityId,
      ownerBusinessId: ctx.business2.id, createdByUserId: ctx.business2.ownerUserId, activityTypes: [], ageTags: [], visitFormats: [] },
  });
  const pkg = (placeId: string, included: string[]) => db.offer.create({
    data: { title: `Package ${run}`, kind: "SERVICE", productType: "PARTY_PACKAGE", placeId, status: "PUBLISHED",
      priceFrom: 485, priceMode: "EXACT", currency: "BYN", details: { includedCategories: included },
      placements: { create: { key: "BIRTHDAY", status: "APPROVED" } } },
  });
  const oldPackage = await pkg(place1.id, ["ANIMATOR"]);
  const newPackage = await pkg(place2.id, ["ANIMATOR"]);
  const clashingPackage = await pkg(place2.id, ["PHOTO"]);

  const order = await db.partyOrder.create({
    data: { ownerUserId: ctx.parent.id, citySlug: "minsk", venueMode: "PACKAGE", status: "NEEDS_ALTERNATIVE", version: 5,
      eventDate, timeFrom: "10:00", timeTo: "13:00", childrenCount: 8, adultsCount: 2,
      packageAddonSnapshot: { packageId: oldPackage.id, stale: true } },
  });
  const anchor = await db.partyOrderItem.create({
    data: { partyOrderId: order.id, category: "OTHER", role: "ANCHOR", offerId: oldPackage.id,
      businessId: business1, status: "NEEDS_DECISION" },
  });
  await db.bookingRequest.create({ data: { businessId: business1, userId: ctx.parent.id, publicationType: "OFFER",
    offerId: oldPackage.id, kind: "PARTY", partyOrderItemId: anchor.id, status: "CANCELLED", partyStage: "CANCELLED",
    partyCloseReason: "BUSINESS_CANCELLED", requestedDate: eventDate, requestedTime: "10:00" } });
  const oldIncluded = await db.partyOrderItem.create({
    data: { partyOrderId: order.id, category: "ANIMATOR", role: "INCLUDED", parentItemId: anchor.id,
      businessId: business1, status: "CANCELLED", position: 1 },
  });
  const photographer = await db.partyOrderItem.create({
    data: { partyOrderId: order.id, category: "PHOTO", role: "STANDALONE", offerId: ctx.photo2.id,
      businessId: ctx.business2.id, status: "CONFIRMED", position: 2 },
  });
  const confirmed = await db.bookingRequest.create({ data: { businessId: ctx.business2.id, userId: ctx.parent.id,
    publicationType: "OFFER", offerId: ctx.photo2.id, kind: "PARTY", partyOrderItemId: photographer.id,
    status: "CONFIRMED", partyStage: "CONFIRMED", requestedDate: eventDate, requestedTime: "10:00" } });
  await db.partyOrderItem.update({ where: { id: photographer.id }, data: { confirmedBookingRequestId: confirmed.id } });

  const call = (offerId: string) => choosePartyAlternative({ ownerUserId: ctx.parent.id, partyId: order.id,
    itemId: anchor.id, offerId, expectedVersion: order.version });
  // A single service cannot replace a package, and a package that repeats the confirmed photographer is refused.
  await assert.rejects(call(ctx.venue2.id), isPartyError(422));
  await assert.rejects(call(clashingPackage.id), isPartyError(422));

  const result = await call(newPackage.id);
  assert.equal(result.alreadyRequested, false);
  const after = await db.partyOrder.findUniqueOrThrow({ where: { id: order.id } });
  assert.equal(after.status, "ANCHOR_PENDING");
  assert.equal(after.packageAddonSnapshot, null);
  assert.equal((await db.partyOrderItem.findUniqueOrThrow({ where: { id: anchor.id } })).offerId, newPackage.id);
  assert.equal((await db.partyOrderItem.findUniqueOrThrow({ where: { id: oldIncluded.id } })).status, "CANCELLED");
  const included = await db.partyOrderItem.findMany({ where: { parentItemId: anchor.id, role: "INCLUDED", status: { not: "CANCELLED" } } });
  assert.deepEqual(included.map(item => [item.category, item.businessId]), [["ANIMATOR", ctx.business2.id]]);
  const kept = await db.partyOrderItem.findUniqueOrThrow({ where: { id: photographer.id } });
  assert.deepEqual([kept.status, kept.confirmedBookingRequestId], ["CONFIRMED", confirmed.id]);
});
