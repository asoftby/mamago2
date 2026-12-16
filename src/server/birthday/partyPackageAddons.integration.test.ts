import assert from "node:assert/strict";
process.env.APP_ENV ??= "test";
import prisma from "@/lib/prisma";
import { readPackageChangeScope } from "@/lib/birthday/packageChangeScope";
import { readPackageAddonSnapshot } from "@/lib/birthday/packageAddonSnapshot";
import { getPublicBirthdayCatalog } from "./catalog.service";
import { projectPackageAddons } from "./packageAddonCatalog";
import { createPartyDraft, readPartyOrder, updatePartyDraft, verifyPartyOffers } from "./partyDraft.service";
import { PartyApiError, updatePartyDraftSchema } from "./partyDraft.validation";
import { submitPartyAnchor } from "./partySubmit.service";
import { replyToPartyRequest } from "./partyBusiness.service";

const url = new URL(process.env.DATABASE_URL ?? "http://invalid");
if (url.hostname !== "127.0.0.1" || url.port !== "55443" || url.pathname !== "/mamago_birthday_it") throw Error("Not isolated IT database");
process.env.PARTY_CONFIRMATION_ENABLED = "true"; // isolated IT process only
const date = new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10);
const key = Math.random().toString(36).slice(2);
async function failure(status: number, run: () => Promise<unknown>) {
  await assert.rejects(run, error => error instanceof PartyApiError && error.status === status);
}

async function main() {
  const parent = await prisma.user.findUniqueOrThrow({ where: { email: "parent@it.test" } });
  const owner = await prisma.user.findUniqueOrThrow({ where: { email: "owner-a@it.test" } });
  const foreign = await prisma.user.findUniqueOrThrow({ where: { email: "owner-b@it.test" } });
  const business = await prisma.business.findFirstOrThrow({ where: { ownerUserId: owner.id } });
  const seed = await prisma.offer.findUniqueOrThrow({ where: { id: "it-offer-pkg" } });
  const offer = await prisma.offer.create({ data: {
    placeId: seed.placeId, kind: seed.kind, productType: "PARTY_PACKAGE", category: "VENUE",
    title: "IT add-on package " + key, status: "PUBLISHED", publishedAt: new Date(), priceFrom: 100, priceMode: "EXACT", currency: "BYN",
    details: { durationMinutes: 120 },
    placements: { create: { key: "BIRTHDAY", status: "APPROVED" } },
    components: { create: [
      { title: "Hall", category: "VENUE", removalPolicy: "REQUIRED", position: 0 },
      { title: "Decor", category: "DECOR", isOptional: true, priceDelta: "10.25", addonMaxQuantity: 3, addonDurationMinutes: 10, position: 1 },
      { title: "Free gift", category: "OTHER", isOptional: true, priceDelta: 0, addonMaxQuantity: 1, addonDurationMinutes: 0, position: 2 },
      { title: "Quote show", category: "SHOW", isOptional: true, addonMaxQuantity: 1, position: 3 },
      { title: "Legacy food", category: "FOOD", isOptional: true, priceDelta: 25, position: 4 },
    ] },
  } });
  // A package can only be answered when it has a resource to confirm against (D-17).
  const unit = await prisma.bookingUnit.create({ data: { businessId: business.id, placeId: seed.placeId, name: "Add-on unit " + key,
    timezone: "Europe/Minsk", rules: { create: [1, 2, 3, 4, 5, 6, 7].map(weekday => ({ weekday, startMinutes: 0, endMinutes: 1440 })) } } });
  await prisma.bookingUnitOffer.create({ data: { offerId: offer.id, bookingUnitId: unit.id } });
  async function catalogue() {
    const row = (await verifyPartyOffers("minsk", [offer.id])).get(offer.id)!;
    return projectPackageAddons(offer.id, row.currency, row.components, row.details);
  }
  const initial = await catalogue();
  const publicInitial = (await getPublicBirthdayCatalog("minsk"))?.find(row => row.id === offer.id);
  assert.ok(publicInitial);
  assert.equal(publicInitial.packageAddonRevision, initial.packageAddonRevision);
  const decor = initial.packageAddons.find(row => row.title === "Decor")!;
  const free = initial.packageAddons.find(row => row.title === "Free gift")!;
  const quote = initial.packageAddons.find(row => row.title === "Quote show")!;
  assert.equal(initial.packageAddons.length, 3);
  assert.equal(free.durationMinutes, 0);
  const input = { packageId: offer.id, revision: initial.packageAddonRevision, selections: [
    { addonId: decor.id, quantity: 2 }, { addonId: free.id, quantity: 1 },
  ] };
  let draft = await createPartyDraft(parent.id, { citySlug: "minsk", venueMode: "PACKAGE" });
  let saved = await updatePartyDraft(parent.id, draft.id, { version: draft.version, anchorOfferId: offer.id,
    addonOfferIds: [], packageAddons: input, eventDate: date, timeFrom: "12:00", timeTo: "14:00",
    childrenCount: 8, adultsCount: 4, contactName: "Local parent", contactPhone: "+375291112233" });
  const snapshot = readPackageAddonSnapshot(saved.packageAddonSnapshot)!;
  assert.equal(snapshot.totalPriceByn, "20.50");
  assert.equal(snapshot.totalDurationMinutes, 20);
  assert.equal(snapshot.baseDurationMinutes, 120);
  assert.equal(saved.items.length, 2, "optional add-ons must not create independent items");
  assert.ok("estimate" in saved && saved.estimate && typeof saved.estimate === "object" && "minimumByn" in saved.estimate);
  assert.equal(saved.estimate.minimumByn, 120.5);
  assert.deepEqual(readPackageAddonSnapshot((await readPartyOrder(parent.id, draft.id)).packageAddonSnapshot), snapshot);
  await failure(404, () => readPartyOrder(foreign.id, draft.id));
  await failure(404, () => updatePartyDraft(foreign.id, draft.id, { version: saved.version, packageAddons: input }));
  await failure(409, () => updatePartyDraft(parent.id, draft.id, { version: draft.version, packageAddons: input }));
  for (const selections of [[{ addonId: decor.id, quantity: 4 }], [{ addonId: decor.id, quantity: 1 }, { addonId: decor.id, quantity: 1 }],
    [{ addonId: "foreign-addon", quantity: 1 }]]) {
    await failure(422, () => updatePartyDraft(parent.id, draft.id, { version: saved.version, packageAddons: { ...input, selections } }));
  }
  assert.equal(updatePartyDraftSchema.safeParse({ version: saved.version, packageAddons: {
    ...input, selections: [{ addonId: decor.id, quantity: 1, unitPriceByn: "0.00" }],
  } }).success, false);
  await failure(422, () => submitPartyAnchor(parent.id, draft.id, saved.version, key + "short"));
  assert.equal((await readPartyOrder(parent.id, draft.id)).status, "DRAFT");
  saved = await updatePartyDraft(parent.id, draft.id, { version: saved.version, timeTo: "15:00",
    anchorOfferId: offer.id, addonOfferIds: [] });
  assert.deepEqual(readPackageAddonSnapshot(saved.packageAddonSnapshot), snapshot);
  // A base duration edit alone must invalidate the public revision even when the chosen window still fits.
  await prisma.offer.update({ where: { id: offer.id }, data: { details: { durationMinutes: 150 } } });
  const longer = await catalogue();
  assert.deepEqual(longer.packageAddons, initial.packageAddons);
  assert.notEqual(longer.packageAddonRevision, initial.packageAddonRevision);
  assert.equal((await getPublicBirthdayCatalog("minsk"))?.find(row => row.id === offer.id)?.packageAddonRevision, longer.packageAddonRevision);
  await failure(409, () => submitPartyAnchor(parent.id, draft.id, saved.version, key + "duration-stale"));
  assert.equal(await prisma.bookingRequest.count({ where: { partyOrderItem: { partyOrderId: draft.id } } }), 0);
  await failure(404, () => updatePartyDraft(foreign.id, draft.id, { version: saved.version, clearPackageAddons: true }));
  await failure(409, () => updatePartyDraft(parent.id, draft.id, { version: saved.version - 1, clearPackageAddons: true }));
  assert.equal(updatePartyDraftSchema.safeParse({ version: saved.version, packageAddons: input, clearPackageAddons: true }).success, false);
  assert.equal(updatePartyDraftSchema.safeParse({ version: saved.version, anchorOfferId: offer.id, addonOfferIds: [], clearPackageAddons: true }).success, false);
  const itemIds = saved.items.map(row => row.id);
  saved = await updatePartyDraft(parent.id, draft.id, { version: saved.version, clearPackageAddons: true });
  assert.equal(saved.packageAddonSnapshot, null);
  assert.deepEqual(saved.items.map(row => row.id), itemIds);
  saved = await updatePartyDraft(parent.id, draft.id, { version: saved.version, packageAddons: { ...input, revision: longer.packageAddonRevision } });
  assert.equal(readPackageAddonSnapshot(saved.packageAddonSnapshot)?.baseDurationMinutes, 150);
  await prisma.packageComponent.update({ where: { id: decor.id }, data: { priceDelta: "15.00" } });
  await failure(409, () => submitPartyAnchor(parent.id, draft.id, saved.version, key + "stale"));
  assert.equal(await prisma.bookingRequest.count({ where: { partyOrderItem: { partyOrderId: draft.id } } }), 0);
  saved = await updatePartyDraft(parent.id, draft.id, { version: saved.version, packageAddons: { ...input, selections: [] } });
  assert.equal(saved.packageAddonSnapshot, null);
  const current = await catalogue();
  saved = await updatePartyDraft(parent.id, draft.id, { version: saved.version, packageAddons: { ...input, revision: current.packageAddonRevision } });
  process.env.PARTY_CONFIRMATION_ENABLED = "false";
  await failure(422, () => submitPartyAnchor(parent.id, draft.id, saved.version, key + "disabled"));
  assert.equal((await readPartyOrder(parent.id, draft.id)).status, "DRAFT");
  process.env.PARTY_CONFIRMATION_ENABLED = "true";
  const submitted = await submitPartyAnchor(parent.id, draft.id, saved.version, key + "fresh");
  const scope = readPackageChangeScope((await prisma.bookingRequest.findUniqueOrThrow({ where: { id: submitted.request.id } })).bookingPriceSnapshot)!;
  assert.equal(scope.requestedPrice.amountByn, "130.00");
  assert.equal(scope.packageAddons?.lines.length, 2);
  assert.equal(scope.standalone.length, 0);
  assert.equal(await prisma.bookingRequest.count({ where: { partyOrderItem: { partyOrderId: draft.id } } }), 1);
  const reply = await replyToPartyRequest({ businessId: business.id, actorUserId: owner.id, requestId: submitted.request.id,
    idempotencyKey: key + "reply", input: { type: "AS_REQUESTED", expectedStage: "SENT", expectedQuoteVersion: 0,
    priceByn: 130, includes: "Decor and gift", durationMinutes: 180 } });
  assert.equal(reply.quote.status, "ACTIVE");

  draft = await createPartyDraft(parent.id, { citySlug: "minsk", venueMode: "PACKAGE" });
  saved = await updatePartyDraft(parent.id, draft.id, { version: draft.version, anchorOfferId: offer.id, addonOfferIds: [],
    packageAddons: { ...input, revision: current.packageAddonRevision, selections: [{ addonId: quote.id, quantity: 1 }] },
  });
  assert.ok("estimate" in saved && saved.estimate && typeof saved.estimate === "object" && "unknownCount" in saved.estimate);
  assert.equal(saved.estimate.unknownCount, 1);
  assert.equal(readPackageAddonSnapshot(saved.packageAddonSnapshot)?.totalPriceByn, null);
  assert.equal(readPackageAddonSnapshot(saved.packageAddonSnapshot)?.totalDurationMinutes, null);
  saved = await updatePartyDraft(parent.id, draft.id, { version: saved.version, eventDate: date,
    timeFrom: "12:00", timeTo: "15:00", childrenCount: 8, adultsCount: 4,
    contactName: "Local parent", contactPhone: "+375291112233" });
  const quoted = await submitPartyAnchor(parent.id, draft.id, saved.version, key + "quote");
  const quoteScope = readPackageChangeScope((await prisma.bookingRequest.findUniqueOrThrow({ where: { id: quoted.request.id } })).bookingPriceSnapshot)!;
  assert.equal(quoteScope.requestedPrice.mode, "ON_REQUEST");
  assert.equal(quoteScope.requestedPrice.amountByn, null);
  await failure(422, () => replyToPartyRequest({ businessId: business.id, actorUserId: owner.id, requestId: quoted.request.id,
    idempotencyKey: key + "quote-wrong", input: { type: "AS_REQUESTED", expectedStage: "SENT", expectedQuoteVersion: 0,
    priceByn: 140, includes: "Quote show", durationMinutes: 180 } }));
  const modified = await replyToPartyRequest({ businessId: business.id, actorUserId: owner.id, requestId: quoted.request.id,
    idempotencyKey: key + "quote-modified", input: { type: "MODIFIED", expectedStage: "SENT", expectedQuoteVersion: 0,
    priceByn: 140, includes: "Quote show", durationMinutes: 180, changeReason: "Уточнена стоимость шоу" } });
  assert.equal(modified.quote.status, "ACTIVE");

  draft = await createPartyDraft(parent.id, { citySlug: "minsk", venueMode: "PACKAGE" });
  saved = await updatePartyDraft(parent.id, draft.id, { version: draft.version, anchorOfferId: offer.id, addonOfferIds: [],
    packageAddons: { ...input, revision: current.packageAddonRevision } });
  await prisma.offer.update({ where: { id: offer.id }, data: { status: "DRAFT" } });
  // Clearing requires neither a current publication nor a compatible format.
  await prisma.partyOrder.update({ where: { id: draft.id }, data: { venueMode: "HOME" } });
  saved = await updatePartyDraft(parent.id, draft.id, { version: saved.version, clearPackageAddons: true });
  assert.equal(saved.packageAddonSnapshot, null);
  assert.equal(saved.items.find(row => row.role === "ANCHOR")?.offerId, offer.id);
  await prisma.offer.update({ where: { id: offer.id }, data: { status: "PUBLISHED" } });
  await prisma.partyOrder.update({ where: { id: draft.id }, data: { packageAddonSnapshot: { broken: true }, venueMode: "PACKAGE" } });
  assert.deepEqual((await readPartyOrder(parent.id, draft.id)).packageAddonSnapshot, { broken: true });
  await failure(422, () => submitPartyAnchor(parent.id, draft.id, saved.version, key + "corrupt"));
  saved = await updatePartyDraft(parent.id, draft.id, { version: saved.version, clearPackageAddons: true });
  assert.equal(saved.packageAddonSnapshot, null);
  saved = await updatePartyDraft(parent.id, draft.id, { version: saved.version, packageAddons: { ...input, revision: current.packageAddonRevision } });
  saved = await updatePartyDraft(parent.id, draft.id, { version: saved.version, anchorOfferId: seed.id, addonOfferIds: [] });
  assert.equal(saved.packageAddonSnapshot, null);
  console.log("PASS package add-on draft/restore, CAS/ACL, forged selections, base-duration and price revisions, clear-only repair, owner exact/quote flow and package switch");
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
