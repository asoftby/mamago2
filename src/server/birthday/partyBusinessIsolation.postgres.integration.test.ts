/**
 * Real PostgreSQL: OWNER/MANAGER access and cross-business isolation for
 * business party actions (AUDIT LX-09/P1 regression set).
 *
 * Pins the current policy: an active OWNER or MANAGER resolves to the
 * business and may act on its party requests; an inactive member, a parent
 * and another business get nothing (404, indistinguishable from missing).
 * MANAGER rights on confirm/prepaid are owner decision D6 — if it changes,
 * this test is where the new rule must be pinned.
 *
 * DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5434/mamago_birthday_it \
 *   NODE_OPTIONS=--conditions=react-server pnpm exec tsx --test \
 *   src/server/birthday/partyBusinessIsolation.postgres.integration.test.ts
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { PrismaClient } from "@prisma/client";
import { PartyApiError } from "./partyDraft.validation";
import { listBusinessPartyRequests, replyToPartyRequest } from "./partyBusiness.service";
import { confirmPartyRequest } from "./partyConfirm.service";
import { markPartyPrepaid } from "./partyPrepaid.service";
import { resolveExpiredPartyQuote } from "./partyQuoteResolution.service";
import { listPartyConfirmChoices } from "./partyConfirmChoices.service";
import { getMyBusiness } from "@/server/business/getMyBusiness";

const url = new URL(process.env.DATABASE_URL ?? "http://invalid");
if (!["localhost", "127.0.0.1"].includes(url.hostname) || url.port !== "5434" ||
    url.pathname !== "/mamago_birthday_it") {
  throw new Error("Party integration only permits localhost:5434/mamago_birthday_it");
}

// Confirmation must be on so the tenant check, not the feature gate, is what rejects.
process.env.PARTY_CONFIRMATION_ENABLED = "true";
const db = new PrismaClient();
after(async () => db.$disconnect());
const eventDate = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(),
  new Date().getUTCDate() + 12));
const is404 = (error: unknown) => error instanceof PartyApiError && error.status === 404;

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
  const user = (role: string) => db.user.create({ data: { email: `iso-${role}-${run}@example.test` } });
  const [ownerA, managerA, exManagerA, ownerB, managerB, parent] = await Promise.all(
    ["owner-a", "manager-a", "ex-manager-a", "owner-b", "manager-b", "parent"].map(user));
  const business = async (name: string, ownerId: string) => db.business.create({
    data: { name: `${name} ${run}`, ownerUserId: ownerId, operationalStatus: "ACTIVE",
      members: { create: { userId: ownerId, role: "OWNER" } } },
  });
  const a = await business("Iso A", ownerA.id);
  const b = await business("Iso B", ownerB.id);
  await db.businessMember.createMany({ data: [
    { businessId: a.id, userId: managerA.id, role: "MANAGER" },
    { businessId: a.id, userId: exManagerA.id, role: "MANAGER", isActive: false },
    { businessId: b.id, userId: managerB.id, role: "MANAGER" },
  ] });
  const place = await db.place.create({
    data: {
      title: `Iso hall ${run}`, shortDesc: "Disposable integration fixture",
      status: "PUBLISHED", cityId: city.id, ownerBusinessId: a.id,
      createdByUserId: ownerA.id, activityTypes: [], ageTags: [], visitFormats: [],
    },
  });
  const venue = await db.offer.create({
    data: {
      title: `Iso venue ${run}`, kind: "SERVICE", productType: "PARTY_SERVICE",
      category: "VENUE", placeId: place.id, status: "PUBLISHED",
      placements: { create: { key: "BIRTHDAY", status: "APPROVED" } },
    },
  });
  // A venue can only answer a request when it has a resource to confirm against (D-17).
  const unit = await db.bookingUnit.create({
    data: { businessId: a.id, placeId: place.id, name: `Iso room ${run}`, timezone: "Europe/Minsk",
      rules: { create: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, startMinutes: 0, endMinutes: 1440 })) } },
  });
  await db.bookingUnitOffer.create({ data: { offerId: venue.id, bookingUnitId: unit.id } });
  async function request(stage: "SENT" | "CONFIRMED") {
    const order = await db.partyOrder.create({
      data: {
        ownerUserId: parent.id, citySlug: "minsk", venueMode: "VENUE",
        status: stage === "CONFIRMED" ? "ANCHOR_CONFIRMED" : "ANCHOR_PENDING",
        eventDate, timeFrom: "10:00", timeTo: "11:00", childrenCount: 8, adultsCount: 2,
      },
    });
    const item = await db.partyOrderItem.create({
      data: { partyOrderId: order.id, category: "VENUE", role: "ANCHOR", offerId: venue.id,
        businessId: a.id, status: stage === "CONFIRMED" ? "CONFIRMED" : "REQUESTED" },
    });
    const req = await db.bookingRequest.create({
      data: {
        businessId: a.id, userId: parent.id, publicationType: "OFFER", offerId: venue.id,
        kind: "PARTY", partyOrderItemId: item.id,
        status: stage === "CONFIRMED" ? "CONFIRMED" : "NEW", partyStage: stage,
        responseDueAt: stage === "SENT" ? new Date(Date.now() + 3_600_000) : null,
        requestedDate: eventDate, requestedTime: "10:00", customerName: null, customerPhone: null,
      },
    });
    if (stage === "CONFIRMED") {
      await db.partyOrderItem.update({ where: { id: item.id }, data: { confirmedBookingRequestId: req.id } });
    }
    return req;
  }
  return { a, b, ownerA, managerA, exManagerA, ownerB, managerB, parent, request };
}

test("active OWNER and MANAGER resolve to their own business; others resolve to none", async () => {
  const ctx = await fixture();
  assert.equal((await getMyBusiness(ctx.ownerA.id))?.id, ctx.a.id);
  assert.equal((await getMyBusiness(ctx.managerA.id))?.id, ctx.a.id);
  assert.equal((await getMyBusiness(ctx.managerB.id))?.id, ctx.b.id);
  assert.equal(await getMyBusiness(ctx.exManagerA.id), null, "inactive membership grants nothing");
  assert.equal(await getMyBusiness(ctx.parent.id), null, "a parent is not a business member");
  // Booking-scoped resolution never crosses tenants.
  const req = await ctx.request("SENT");
  assert.equal((await getMyBusiness(ctx.managerA.id, req.id))?.id, ctx.a.id);
  assert.equal(await getMyBusiness(ctx.ownerB.id, req.id), null);
  assert.equal(await getMyBusiness(ctx.managerB.id, req.id), null);
});

test("another business cannot list, answer, confirm, resolve or mark prepaid", async () => {
  const ctx = await fixture();
  const sent = await ctx.request("SENT");
  const confirmed = await ctx.request("CONFIRMED");

  const listB = await listBusinessPartyRequests(ctx.b.id);
  assert.ok(!listB.items.some((row) => row.id === sent.id || row.id === confirmed.id), "B must not see A's requests");
  const listA = await listBusinessPartyRequests(ctx.a.id);
  assert.ok(listA.items.some((row) => row.id === sent.id));

  for (const actor of [ctx.ownerB, ctx.managerB]) {
    await assert.rejects(replyToPartyRequest({
      businessId: ctx.b.id, actorUserId: actor.id, requestId: sent.id, idempotencyKey: randomUUID(),
      input: { type: "AS_REQUESTED", expectedStage: "SENT", expectedQuoteVersion: 0, priceByn: 400, includes: "Room" },
    }), is404);
    await assert.rejects(confirmPartyRequest({
      businessId: ctx.b.id, actorUserId: actor.id, requestId: sent.id,
      expectedQuoteVersion: 1, idempotencyKey: randomUUID(),
    }), is404);
    await assert.rejects(markPartyPrepaid({
      businessId: ctx.b.id, actorUserId: actor.id, requestId: confirmed.id, idempotencyKey: randomUUID(),
    }), is404);
    await assert.rejects(resolveExpiredPartyQuote({
      businessId: ctx.b.id, actorUserId: actor.id, requestId: sent.id, key: randomUUID(),
      resolution: { action: "CLOSE", expectedQuoteVersion: 1 },
    }), is404);
  }
  assert.equal(await listPartyConfirmChoices(ctx.b.id, sent.id).catch((e) => (is404(e) ? null : Promise.reject(e))), null);

  // Nothing changed on A's side.
  assert.equal((await db.bookingRequest.findUniqueOrThrow({ where: { id: sent.id } })).partyStage, "SENT");
  assert.equal(await db.partyQuote.count({ where: { bookingRequestId: sent.id } }), 0);
  const item = await db.partyOrderItem.findFirstOrThrow({ where: { confirmedBookingRequestId: confirmed.id } });
  assert.equal(item.prepaidAt, null);
});

test("MANAGER of the business can answer and mark prepaid (current policy, D6)", async () => {
  const ctx = await fixture();
  const sent = await ctx.request("SENT");
  const replied = await replyToPartyRequest({
    businessId: ctx.a.id, actorUserId: ctx.managerA.id, requestId: sent.id, idempotencyKey: randomUUID(),
    input: { type: "AS_REQUESTED", expectedStage: "SENT", expectedQuoteVersion: 0, priceByn: 400, includes: "Room" },
  });
  assert.equal(replied.alreadyResponded, false);
  assert.equal((await db.bookingRequest.findUniqueOrThrow({ where: { id: sent.id } })).partyStage, "QUOTED");

  const confirmed = await ctx.request("CONFIRMED");
  const prepaid = await markPartyPrepaid({
    businessId: ctx.a.id, actorUserId: ctx.managerA.id, requestId: confirmed.id, idempotencyKey: randomUUID(),
  });
  assert.ok(prepaid.prepaidAt);
  const prepaidAudit = await db.bookingActivity.findFirstOrThrow({
    where: { bookingId: confirmed.id, type: "PREPAYMENT_MARKED" }, select: { actorId: true, actorType: true, payload: true },
  });
  assert.equal(prepaidAudit.actorId, ctx.managerA.id);
  assert.equal(prepaidAudit.actorType, "BUSINESS");
  assert.equal((prepaidAudit.payload as { actorRole?: string }).actorRole, "MANAGER");
});

test("MANAGER confirms an accepted quote; the audit names the manager and the role", async () => {
  const ctx = await fixture();
  const sent = await ctx.request("SENT");
  await replyToPartyRequest({
    businessId: ctx.a.id, actorUserId: ctx.ownerA.id, requestId: sent.id, idempotencyKey: randomUUID(),
    input: { type: "AS_REQUESTED", expectedStage: "SENT", expectedQuoteVersion: 0, priceByn: 400, includes: "Room" },
  });
  // The parent accepted the quote (acceptance itself is covered by party-confirmation tests).
  const quote = await db.partyQuote.findFirstOrThrow({ where: { bookingRequestId: sent.id }, orderBy: { version: "desc" } });
  await db.partyQuote.update({ where: { id: quote.id }, data: { status: "ACCEPTED", decidedAt: new Date(), decidedByUserId: ctx.parent.id } });
  await db.bookingRequest.update({ where: { id: sent.id }, data: { partyStage: "AWAITING_RECONFIRM", responseDueAt: new Date(Date.now() + 3_600_000) } });
  // A home party needs no exclusive room, so confirmation does not depend on inventory setup.
  const item = await db.partyOrderItem.findUniqueOrThrow({ where: { id: sent.partyOrderItemId! }, select: { partyOrderId: true } });
  await db.partyOrder.update({ where: { id: item.partyOrderId }, data: { venueMode: "HOME" } });

  // A revoked manager is refused before anything is locked or written.
  await assert.rejects(confirmPartyRequest({
    businessId: ctx.a.id, actorUserId: ctx.exManagerA.id, requestId: sent.id,
    expectedQuoteVersion: quote.version, idempotencyKey: randomUUID(),
  }), is404);

  const result = await confirmPartyRequest({
    businessId: ctx.a.id, actorUserId: ctx.managerA.id, requestId: sent.id,
    expectedQuoteVersion: quote.version, idempotencyKey: randomUUID(),
  });
  assert.equal(result.confirmed, true);
  const audit = await db.bookingActivity.findFirstOrThrow({
    where: { bookingId: sent.id, type: "STATUS_CHANGED", actorType: "BUSINESS" },
    orderBy: { createdAt: "desc" }, select: { actorId: true, payload: true },
  });
  assert.equal(audit.actorId, ctx.managerA.id);
  assert.deepEqual(
    { stage: (audit.payload as { toStage?: string }).toStage, role: (audit.payload as { actorRole?: string }).actorRole },
    { stage: "CONFIRMED", role: "MANAGER" });
});

test("every business party route takes the tenant from membership, never from the client", async () => {
  const { readFileSync, readdirSync, statSync } = await import("node:fs");
  const { join } = await import("node:path");
  const walk = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : name === "route.ts" ? [p] : [];
  });
  const routes = walk("src/app/api/business/party-requests");
  assert.ok(routes.length >= 6, "expected list, respond, confirm, prepaid, resolve and units routes");
  for (const file of routes) {
    const source = readFileSync(file, "utf8");
    assert.match(source, /getMyBusiness\(user\.id/, `${file} must resolve the business from membership`);
    assert.doesNotMatch(source, /businessId:\s*(body|input|params|searchParams)\b/, `${file} must not take businessId from the request`);
  }
});
