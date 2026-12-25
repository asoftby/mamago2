/**
 * Real PostgreSQL: the parent confirms the final plan only when every requested
 * service is confirmed; a repeat is idempotent and strangers see nothing.
 *
 * DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5434/mamago_birthday_it \
 *   NODE_OPTIONS=--conditions=react-server pnpm exec tsx \
 *   src/server/birthday/partyAgreePlan.postgres.integration.test.ts
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { PrismaClient } from "@prisma/client";
import { PartyApiError } from "./partyDraft.validation";
import { agreePartyPlan } from "./partyAgreePlan.service";
import { cancelConfirmedPartyRequest } from "./partyBusinessCancel.service";
import { requestPartyCancellation } from "./partyCancelRequest.service";

const url = new URL(process.env.DATABASE_URL ?? "http://invalid");
if (!["localhost", "127.0.0.1"].includes(url.hostname) || url.port !== "5434" ||
    url.pathname !== "/mamago_birthday_it") {
  throw new Error("Party integration only permits localhost:5434/mamago_birthday_it");
}

const db = new PrismaClient();
after(async () => db.$disconnect());
const isPartyError = (status: number) => (error: unknown) =>
  error instanceof PartyApiError && error.status === status;

async function fixture() {
  const run = randomUUID().slice(0, 9);
  const parent = await db.user.create({ data: { email: `agree-parent-${run}@example.test` } });
  const stranger = await db.user.create({ data: { email: `agree-stranger-${run}@example.test` } });
  const order = await db.partyOrder.create({
    data: {
      ownerUserId: parent.id, citySlug: "minsk", venueMode: "HOME", status: "ANCHOR_CONFIRMED", version: 4,
      eventDate: new Date(Date.now() + 10 * 86_400_000), timeFrom: "12:00", timeTo: "14:00",
    },
  });
  await db.partyOrderItem.create({ data: { partyOrderId: order.id, category: "ANIMATOR", role: "ANCHOR", status: "CONFIRMED" } });
  await db.partyOrderItem.create({ data: { partyOrderId: order.id, category: "CAKE", role: "INCLUDED", status: "PLANNED", position: 1 } });
  const addon = await db.partyOrderItem.create({
    data: { partyOrderId: order.id, category: "PHOTO", role: "STANDALONE", status: "REQUESTED", position: 2 },
  });
  return { parent, stranger, order, addon };
}

test("the plan is confirmed only after every requested service is confirmed", async () => {
  const ctx = await fixture();
  await assert.rejects(agreePartyPlan(ctx.stranger.id, ctx.order.id, 4), isPartyError(404));
  await assert.rejects(agreePartyPlan(ctx.parent.id, ctx.order.id, 4), (error: unknown) =>
    isPartyError(409)(error) && /не все исполнители ответили/.test((error as Error).message));

  await db.partyOrderItem.update({ where: { id: ctx.addon.id }, data: { status: "CONFIRMED" } });
  await assert.rejects(agreePartyPlan(ctx.parent.id, ctx.order.id, 3), isPartyError(409), "stale version");

  const agreed = await agreePartyPlan(ctx.parent.id, ctx.order.id, 4);
  assert.deepEqual({ agreed: agreed.agreed, already: agreed.alreadyAgreed }, { agreed: true, already: false });
  const stored = await db.partyOrder.findUniqueOrThrow({ where: { id: ctx.order.id } });
  assert.equal(stored.status, "AGREED");
  assert.equal(stored.version, 5);
  assert.equal((await agreePartyPlan(ctx.parent.id, ctx.order.id, 4)).alreadyAgreed, true, "a repeat is idempotent");
});

test("concurrent confirmations agree the plan exactly once", async () => {
  const ctx = await fixture();
  await db.partyOrderItem.update({ where: { id: ctx.addon.id }, data: { status: "CONFIRMED" } });
  const results = await Promise.all([1, 2, 3].map(() => agreePartyPlan(ctx.parent.id, ctx.order.id, 4)));
  assert.equal(results.filter(result => !result.alreadyAgreed).length, 1);
  assert.equal((await db.partyOrder.findUniqueOrThrow({ where: { id: ctx.order.id } })).version, 5);
});

for (const [role, expected] of [["STANDALONE", "ANCHOR_CONFIRMED"], ["ANCHOR", "NEEDS_ALTERNATIVE"]] as const) {
  test(`a performer leaving an agreed plan reopens it (${role})`, async () => {
    const ctx = await fixture();
    const owner = await db.user.create({ data: { email: `agree-owner-${randomUUID()}@example.test` } });
    const business = await db.business.create({
      data: { ownerUserId: owner.id, name: "Synthetic performer", verificationStatus: "APPROVED", operationalStatus: "ACTIVE" },
    });
    await db.businessMember.create({ data: { businessId: business.id, userId: owner.id, role: "OWNER", isActive: true } });
    const item = await db.partyOrderItem.findFirstOrThrow({ where: { partyOrderId: ctx.order.id, role } });
    const request = await db.bookingRequest.create({ data: {
      businessId: business.id, userId: ctx.parent.id, publicationType: "OFFER", kind: "PARTY",
      partyOrderItemId: item.id, status: "CONFIRMED", partyStage: "CONFIRMED",
    } });
    await db.partyOrderItem.update({ where: { id: item.id },
      data: { status: "CONFIRMED", confirmedBookingRequestId: request.id } });
    await db.partyOrder.update({ where: { id: ctx.order.id }, data: { status: "AGREED" } });

    await cancelConfirmedPartyRequest({ businessId: business.id, actorUserId: owner.id, requestId: request.id, reason: "Synthetic" });
    const stored = await db.partyOrder.findUniqueOrThrow({ where: { id: ctx.order.id } });
    assert.equal(stored.status, expected);
    assert.equal(stored.version, ctx.order.version + 1);
  });
}

test("a finished party accepts no cancellation request", async () => {
  const ctx = await fixture();
  await db.partyOrder.update({ where: { id: ctx.order.id }, data: { status: "COMPLETED" } });
  await assert.rejects(requestPartyCancellation({ ownerUserId: ctx.parent.id, partyId: ctx.order.id, comment: null }), isPartyError(409));
});
