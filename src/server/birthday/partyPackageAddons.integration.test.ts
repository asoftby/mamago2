import assert from "node:assert/strict";
process.env.APP_ENV ??= "test";
import prisma from "@/lib/prisma";
import { readPackageChangeScope } from "@/lib/birthday/packageChangeScope";
import { readPackageAddonSnapshot } from "@/lib/birthday/packageAddonSnapshot";
import { projectPackageAddons } from "./packageAddonCatalog";
import { createPartyDraft, readPartyOrder, updatePartyDraft, verifyPartyOffers } from "./partyDraft.service";
import { PartyApiError, updatePartyDraftSchema } from "./partyDraft.validation";
import { submitPartyAnchor } from "./partySubmit.service";
import { replyToPartyRequest } from "./partyBusiness.service";

const url = new URL(process.env.DATABASE_URL ?? "http://invalid");
if (url.hostname !== "127.0.0.1" || url.port !== "55443" || url.pathname !== "/mamago_birthday_it") throw Error("Not isolated IT database");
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
  async function catalogue() {
    const row = (await verifyPartyOffers("minsk", [offer.id])).get(offer.id)!;
    return projectPackageAddons(offer.id, row.currency, row.components);
  }
  const initial = await catalogue();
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
  await prisma.packageComponent.update({ where: { id: decor.id }, data: { priceDelta: "15.00" } });
  await failure(409, () => submitPartyAnchor(parent.id, draft.id, saved.version, key + "stale"));
  assert.equal(await prisma.bookingRequest.count({ where: { partyOrderItem: { partyOrderId: draft.id } } }), 0);
  saved = await updatePartyDraft(parent.id, draft.id, { version: saved.version, packageAddons: { ...input, selections: [] } });
  assert.equal(saved.packageAddonSnapshot, null);
  const current = await catalogue();
  saved = await updatePartyDraft(parent.id, draft.id, { version: saved.version, packageAddons: { ...input, revision: current.packageAddonRevision } });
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
  saved = await updatePartyDraft(parent.id, draft.id, { version: saved.version, anchorOfferId: seed.id, addonOfferIds: [] });
  assert.equal(saved.packageAddonSnapshot, null);
  console.log("PASS package add-on draft/restore, CAS/ACL, forged selections, duration, stale revision, owner quote and package switch");
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
