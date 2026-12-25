/**
 * LX-01: «Праздники» placement follows moderation. Disposable localhost PG only.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { PrismaClient } from "@prisma/client";
import prisma from "@/lib/prisma";
import { approveOffer, rejectOffer } from "@/server/services/moderation.service";
import { getPublicBirthdayOfferWhere } from "@/server/birthday/birthdayOfferVisibility";
import {
  approveRequestedBirthdayPlacementInTx,
  BirthdayPlacementError,
  setBirthdayPlacementByAdmin,
} from "./birthdayPlacementModeration";
import { syncOfferPersistenceLayer } from "./offerPersistence";
import {
  applyBirthdayPlacementBackfill,
  planBirthdayPlacementBackfill,
} from "../../../scripts/release/backfill-birthday-placements";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl || !["127.0.0.1", "localhost"].includes(new URL(databaseUrl).hostname)) {
  throw new Error("birthday placement tests require a disposable localhost PostgreSQL DATABASE_URL");
}

const run = randomUUID().slice(0, 8);
const adminId = `bp-admin-${run}`;
const ownerId = `bp-owner-${run}`;
let cityId = "";
let countryId = "";
let placeId = "";
const offerIds: string[] = [];
const actor = () => ({ id: adminId, role: "MODERATOR" });

async function partyOffer(status: "PENDING" | "PUBLISHED", placement: "REQUESTED" | "REJECTED" | null = "REQUESTED", productType: "PARTY_PACKAGE" | "PARTY_SERVICE" | "ONE_TIME_ACTIVITY" = "PARTY_PACKAGE") {
  const offer = await prisma.offer.create({ data: {
    placeId, kind: "SERVICE", productType, title: `Party ${run} ${offerIds.length}`, status,
    ...(productType === "PARTY_SERVICE" ? { category: "ANIMATOR" } : {}),
    ...(placement ? { placements: { create: { key: "BIRTHDAY", status: placement } } } : {}),
  } });
  offerIds.push(offer.id);
  return offer.id;
}
const placementOf = async (offerId: string) =>
  (await prisma.offerPlacement.findUnique({ where: { offerId_key: { offerId, key: "BIRTHDAY" } } }))?.status ?? null;
const inCatalogue = async (offerId: string) =>
  (await prisma.offer.count({ where: { AND: [{ id: offerId }, getPublicBirthdayOfferWhere(cityId)] } })) === 1;

before(async () => {
  await prisma.user.create({ data: { id: adminId, email: `${adminId}@example.test`, role: "MODERATOR" } });
  await prisma.user.create({ data: { id: ownerId, email: `${ownerId}@example.test` } });
  const business = await prisma.business.create({ data: { name: `bp-${run}`, ownerUserId: ownerId, status: "APPROVED" } });
  countryId = (await prisma.country.create({ data: { name: `BP ${run}`, slug: `bp-${run}` } })).id;
  cityId = (await prisma.city.create({ data: { name: `City ${run}`, slug: `city-${run}`, countryId } })).id;
  placeId = (await prisma.place.create({ data: {
    title: `BP place ${run}`, shortDesc: "Test", createdByUserId: ownerId, ownerBusinessId: business.id,
    activityTypes: [], ageTags: [], visitFormats: [], status: "PUBLISHED", cityId,
  } })).id;
});

// The free plan allows one published offer: offers of earlier tests must not use up the limit.
beforeEach(async () => {
  await prisma.offer.updateMany({ where: { id: { in: offerIds } }, data: { archivedAt: new Date() } });
});

after(async () => {
  await prisma.adminAuditLog.deleteMany({ where: { entityId: { in: offerIds } } });
  await prisma.offer.deleteMany({ where: { id: { in: offerIds } } });
  const place = await prisma.place.findUnique({ where: { id: placeId }, select: { ownerBusinessId: true } });
  await prisma.place.deleteMany({ where: { id: placeId } });
  if (place?.ownerBusinessId) await prisma.business.deleteMany({ where: { id: place.ownerBusinessId } });
  await prisma.user.deleteMany({ where: { id: { in: [adminId, ownerId] } } });
  await prisma.city.deleteMany({ where: { id: cityId } });
  await prisma.country.deleteMany({ where: { id: countryId } });
  await prisma.$disconnect();
});

test("moderator approval publishes the party offer and approves its requested placement, with audit", async () => {
  const id = await partyOffer("PENDING");
  assert.equal(await inCatalogue(id), false);
  await approveOffer(id, adminId, "MODERATOR");
  assert.equal(await placementOf(id), "APPROVED");
  assert.equal(await inCatalogue(id), true);
  const audit = await prisma.adminAuditLog.findFirst({ where: { entityId: id, action: "offer.placement_approved" } });
  assert.equal(audit?.actorId, adminId);
});

test("a rejected offer never reaches the catalogue", async () => {
  const id = await partyOffer("PENDING");
  await rejectOffer(id, adminId, "Нет фото");
  assert.equal(await placementOf(id), "REQUESTED");
  assert.equal(await inCatalogue(id), false);
});

test("unpublished, non-party or withdrawn offers are not approved implicitly", async () => {
  const pending = await partyOffer("PENDING");
  const classes = await partyOffer("PUBLISHED", "REQUESTED", "ONE_TIME_ACTIVITY");
  const withdrawn = await partyOffer("PUBLISHED", "REJECTED");
  for (const id of [pending, classes, withdrawn]) {
    assert.equal(await prisma.$transaction((tx) => approveRequestedBirthdayPlacementInTx(tx, id, actor(), "offer.revision_approve")), false);
  }
  assert.equal(await placementOf(pending), "REQUESTED");
  assert.equal(await placementOf(classes), "REQUESTED");
  assert.equal(await placementOf(withdrawn), "REJECTED");
});

test("admin can withdraw with a reason; withdrawal survives later moderation", async () => {
  const id = await partyOffer("PENDING");
  await approveOffer(id, adminId, "MODERATOR");
  await assert.rejects(setBirthdayPlacementByAdmin({ offerId: id, actor: actor(), action: "WITHDRAW" }),
    (e: unknown) => e instanceof BirthdayPlacementError && e.code === "REASON_REQUIRED");
  const result = await setBirthdayPlacementByAdmin({ offerId: id, actor: actor(), action: "WITHDRAW", reason: "Жалобы родителей" });
  assert.deepEqual(result, { status: "REJECTED", changed: true });
  assert.equal(await inCatalogue(id), false);
  assert.equal(await prisma.$transaction((tx) => approveRequestedBirthdayPlacementInTx(tx, id, actor(), "offer.revision_approve")), false);
  assert.equal(await placementOf(id), "REJECTED");
  const audit = await prisma.adminAuditLog.findFirst({ where: { entityId: id, action: "offer.placement_withdrawn" } });
  assert.equal(audit?.reason, "Жалобы родителей");
  // Explicit admin re-approval is allowed and idempotent.
  assert.equal((await setBirthdayPlacementByAdmin({ offerId: id, actor: actor(), action: "APPROVE" })).changed, true);
  assert.equal((await setBirthdayPlacementByAdmin({ offerId: id, actor: actor(), action: "APPROVE" })).changed, false);
});

test("an ordinary save that still lists «Праздники» keeps an admin withdrawal", async () => {
  const id = await partyOffer("PUBLISHED", "REJECTED");
  const changed = await prisma.$transaction(async (tx) => {
    await syncOfferPersistenceLayer({
      db: tx, offerId: id, actorUserId: ownerId, productType: "PARTY_PACKAGE",
      requestedPlacements: ["BIRTHDAY"], requestedPlacementsProvided: true,
    });
    return approveRequestedBirthdayPlacementInTx(tx, id, actor(), "offer.direct_publish");
  });
  assert.equal(changed, false);
  assert.equal(await placementOf(id), "REJECTED");
  assert.equal(await inCatalogue(id), false);
});

test("a failed placement approval leaves the offer pending, so moderation can be retried", async () => {
  const id = await partyOffer("PENDING");
  // An unknown reviewer violates the placement's foreign key inside the transaction.
  await assert.rejects(approveOffer(id, `missing-${run}`, "MODERATOR"));
  const offer = await prisma.offer.findUnique({ where: { id }, select: { status: true, publishedAt: true } });
  assert.deepEqual(offer, { status: "PENDING", publishedAt: null });
  assert.equal(await placementOf(id), "REQUESTED");
  await approveOffer(id, adminId, "MODERATOR");
  assert.equal(await placementOf(id), "APPROVED");
  assert.equal(await inCatalogue(id), true);
});

test("admin approval is refused for unpublished or non-party offers", async () => {
  const pending = await partyOffer("PENDING");
  await assert.rejects(setBirthdayPlacementByAdmin({ offerId: pending, actor: actor(), action: "APPROVE" }),
    (e: unknown) => e instanceof BirthdayPlacementError && e.code === "NOT_PUBLISHED");
  const classes = await partyOffer("PUBLISHED", "REQUESTED", "ONE_TIME_ACTIVITY");
  await assert.rejects(setBirthdayPlacementByAdmin({ offerId: classes, actor: actor(), action: "APPROVE" }),
    (e: unknown) => e instanceof BirthdayPlacementError && e.code === "NOT_A_PARTY_OFFER");
});

test("backfill: dry-run plans, apply is idempotent and skips withdrawn placements", async () => {
  const requested = await partyOffer("PUBLISHED", "REQUESTED", "PARTY_SERVICE");
  const missing = await partyOffer("PUBLISHED", null);
  const withdrawn = await partyOffer("PUBLISHED", "REJECTED");
  const db = new PrismaClient({ datasourceUrl: databaseUrl });
  try {
    const plan = await planBirthdayPlacementBackfill(db);
    assert.ok(plan.approve.includes(requested));
    assert.ok(plan.create.includes(missing));
    assert.ok(plan.skippedWithdrawn.includes(withdrawn));
    assert.equal(await placementOf(requested), "REQUESTED", "dry-run must not write");
    await applyBirthdayPlacementBackfill(db, plan, "test-run");
    assert.equal(await placementOf(requested), "APPROVED");
    assert.equal(await placementOf(missing), "APPROVED");
    assert.equal(await placementOf(withdrawn), "REJECTED");
    const again = await planBirthdayPlacementBackfill(db);
    assert.ok(![requested, missing].some((id) => again.approve.includes(id) || again.create.includes(id)));
    assert.equal(await applyBirthdayPlacementBackfill(db, plan, "test-run-2"), 0);
  } finally {
    await db.$disconnect();
  }
});
