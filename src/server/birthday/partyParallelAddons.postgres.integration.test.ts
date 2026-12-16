/**
 * Real PostgreSQL: with PARTY_PARALLEL_ADDONS_ENABLED independent add-ons are
 * requested together with the main service and stay answerable while it is
 * pending or being replaced. Venue-dependent decor still waits.
 *
 * DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5434/mamago_birthday_it \
 *   NODE_OPTIONS=--conditions=react-server pnpm exec tsx \
 *   src/server/birthday/partyParallelAddons.postgres.integration.test.ts
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { PrismaClient } from "@prisma/client";
import { submitPartyAnchor } from "./partySubmit.service";
import { replyToPartyRequest } from "./partyBusiness.service";
import { acceptPartyQuote } from "./partyQuoteAcceptance.service";

process.env.APP_ENV ??= "test"; // party submission needs a released section

const url = new URL(process.env.DATABASE_URL ?? "http://invalid");
if (!["localhost", "127.0.0.1"].includes(url.hostname) || url.port !== "5434" ||
    url.pathname !== "/mamago_birthday_it") {
  throw new Error("Party integration only permits localhost:5434/mamago_birthday_it");
}

const db = new PrismaClient();
after(async () => db.$disconnect());
const eventDate = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(),
  new Date().getUTCDate() + 10));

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
  const owner = await db.user.create({ data: { email: `par-owner-${run}@example.test` } });
  const parent = await db.user.create({ data: { email: `par-parent-${run}@example.test` } });
  const business = await db.business.create({
    data: { name: `Parallel business ${run}`, ownerUserId: owner.id, operationalStatus: "ACTIVE" },
  });
  await db.businessMember.create({ data: { businessId: business.id, userId: owner.id, role: "OWNER", isActive: true } })
    .catch(() => undefined);
  const place = await db.place.create({
    data: {
      title: `Parallel hall ${run}`, shortDesc: "Disposable integration fixture",
      status: "PUBLISHED", cityId: city.id, ownerBusinessId: business.id,
      createdByUserId: owner.id, activityTypes: [], ageTags: [], visitFormats: [],
    },
  });
  const offer = (category: "VENUE" | "PHOTO" | "DECOR") => db.offer.create({
    data: {
      title: `Parallel ${category} ${run}`, kind: "SERVICE", productType: "PARTY_SERVICE",
      category, placeId: place.id, status: "PUBLISHED", priceFrom: 200, priceMode: "FROM", currency: "BYN",
      placements: { create: { key: "BIRTHDAY", status: "APPROVED" } },
    },
  });
  const [venue, photo, decor] = await Promise.all([offer("VENUE"), offer("PHOTO"), offer("DECOR")]);
  const order = await db.partyOrder.create({
    data: {
      ownerUserId: parent.id, citySlug: "minsk", venueMode: "VENUE", status: "DRAFT", version: 1,
      eventDate, timeFrom: "12:00", timeTo: "14:00", childrenCount: 8, adultsCount: 2, childAge: 6,
      contactName: "Test Parent", contactPhone: "+375291112233",
    },
  });
  const item = (category: "VENUE" | "PHOTO" | "DECOR", offerId: string, position: number) => db.partyOrderItem.create({
    data: { partyOrderId: order.id, category, role: position === 0 ? "ANCHOR" : "STANDALONE",
      offerId, businessId: business.id, status: "PLANNED", position },
  });
  const anchor = await item("VENUE", venue.id, 0);
  const photoItem = await item("PHOTO", photo.id, 1);
  const decorItem = await item("DECOR", decor.id, 2);
  return { owner, parent, business, order, anchor, photoItem, decorItem };
}

async function withFlag<T>(value: string | undefined, run: () => Promise<T>): Promise<T> {
  const previous = process.env.PARTY_PARALLEL_ADDONS_ENABLED;
  if (value === undefined) delete process.env.PARTY_PARALLEL_ADDONS_ENABLED;
  else process.env.PARTY_PARALLEL_ADDONS_ENABLED = value;
  try { return await run(); } finally {
    if (previous === undefined) delete process.env.PARTY_PARALLEL_ADDONS_ENABLED;
    else process.env.PARTY_PARALLEL_ADDONS_ENABLED = previous;
  }
}

const requestsFor = (itemId: string) => db.bookingRequest.findMany({
  where: { partyOrderItemId: itemId }, select: { id: true, partyStage: true },
});

test("flag off: only the main service is requested at submit", async () => {
  const ctx = await fixture();
  await withFlag(undefined, () => submitPartyAnchor(ctx.parent.id, ctx.order.id, 1, randomUUID()));
  assert.equal((await requestsFor(ctx.anchor.id)).length, 1);
  assert.equal((await requestsFor(ctx.photoItem.id)).length, 0);
  assert.equal((await requestsFor(ctx.decorItem.id)).length, 0);
});

test("flag on: independent add-ons go out at once and stay answerable while the venue is replaced", async () => {
  const ctx = await fixture();
  const key = randomUUID();
  await withFlag("true", async () => {
    await submitPartyAnchor(ctx.parent.id, ctx.order.id, 1, key);
    // A retried submit must not duplicate add-on requests.
    await submitPartyAnchor(ctx.parent.id, ctx.order.id, 1, key);

    const photoRequests = await requestsFor(ctx.photoItem.id);
    assert.equal(photoRequests.length, 1, "photo is requested together with the venue");
    assert.equal((await requestsFor(ctx.decorItem.id)).length, 0, "decor waits for the venue");
    assert.equal((await db.partyOrderItem.findUniqueOrThrow({ where: { id: ctx.decorItem.id } })).status, "PLANNED");
    assert.equal(await db.partyOutbox.count({
      where: { eventType: "PARTY_REQUEST_SENT", aggregateId: photoRequests[0].id },
    }), 1);

    const reply = (requestId: string, input: Parameters<typeof replyToPartyRequest>[0]["input"]) =>
      replyToPartyRequest({ businessId: ctx.business.id, actorUserId: ctx.owner.id, requestId,
        idempotencyKey: randomUUID(), input });
    const photoQuote = await reply(photoRequests[0].id, { type: "MODIFIED", expectedStage: "SENT",
      expectedQuoteVersion: 0, priceByn: 250, includes: "2 часа съёмки", changeReason: "Своя цена за съёмку" });
    assert.equal(photoQuote.quote.status, "ACTIVE", "the photographer answers while the venue is pending");

    const [venueRequest] = await requestsFor(ctx.anchor.id);
    await reply(venueRequest.id, { type: "DECLINED", expectedStage: "SENT", expectedQuoteVersion: 0,
      declineReason: "DATE_BUSY" });
    assert.equal((await db.partyOrder.findUniqueOrThrow({ where: { id: ctx.order.id } })).status, "NEEDS_ALTERNATIVE");

    const accepted = await acceptPartyQuote({ userId: ctx.parent.id, orderId: ctx.order.id,
      requestId: photoRequests[0].id, quoteId: photoQuote.quote.id, expectedVersion: photoQuote.quote.version });
    assert.equal(accepted.awaitingBusinessConfirmation, true,
      "the parent keeps the photographer while choosing another venue");
  });
});
