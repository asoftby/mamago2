import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { PrismaClient, type Prisma } from "@prisma/client";
import {
  approvePlaceRevision, getOrCreatePlaceRevision, PlaceRevisionModerationError, PlaceRevisionValidationError,
  rejectPlaceRevision, requestPlaceRevisionChanges, savePlaceRevisionDraft, submitPlaceRevisionForModeration,
} from "./placeRevision.service";
import { loadPlaceForWizard } from "@/lib/content-editor/loadPlaceForWizard";
import { findPlaceBySlugInCity, getPublicPlaceRedirectPath } from "@/lib/slug/placeSlugService";

const url = process.env.DATABASE_URL;
if (!url || !["127.0.0.1", "localhost"].includes(new URL(url).hostname)) {
  throw new Error("placeRevision integration requires disposable localhost PostgreSQL");
}
const db = new PrismaClient({ datasourceUrl: url });
const run = randomUUID().slice(0, 8);
const owner = { id: `place-owner-${run}`, role: "BUSINESS_OWNER" as const };
const admin = { id: `place-admin-${run}`, role: "ADMIN" as const };
const stranger = { id: `place-stranger-${run}`, role: "BUSINESS_OWNER" as const };
let businessId = "";
let placeId = "";
let countryId = "";
const extraPlaceIds: string[] = [];
const cityIds: string[] = [];
const categories: string[] = [];

after(async () => {
  if (placeId) {
    await db.moderationLog.deleteMany({ where: { entityId: placeId } });
    await db.notification.deleteMany({ where: { entityId: placeId } });
    await db.place.delete({ where: { id: placeId } });
  }
  if (extraPlaceIds.length) {
    await db.moderationLog.deleteMany({ where: { entityId: { in: extraPlaceIds } } });
    await db.notification.deleteMany({ where: { entityId: { in: extraPlaceIds } } });
    await db.place.deleteMany({ where: { id: { in: extraPlaceIds } } });
  }
  if (cityIds.length) await db.city.deleteMany({ where: { id: { in: cityIds } } });
  if (countryId) await db.country.delete({ where: { id: countryId } });
  for (const id of categories.reverse()) await db.eventCategory.delete({ where: { id } });
  if (businessId) await db.business.delete({ where: { id: businessId } });
  await db.user.deleteMany({ where: { id: { in: [owner.id, admin.id, stranger.id] } } });
  await db.$disconnect();
});

async function category(key: string, parentId?: string) {
  const item = await db.eventCategory.create({ data: {
    nameRu: key, nameEn: key, slug: `place-revision-${run}-${key}`,
    publicationType: "PLACE", parentId, isActive: true,
  } });
  categories.push(item.id);
  return item.id;
}

test("business edits are saved privately, reopened, validated and atomically published", async () => {
  await db.user.createMany({ data: [owner, admin, stranger].map(user => ({ ...user, email: `${user.id}@example.test` })) });
  businessId = (await db.business.create({ data: { name: `test-${run}`, ownerUserId: owner.id } })).id;
  await db.businessMember.create({ data: { businessId, userId: owner.id, role: "OWNER" } });
  const primary = await category("root");
  const sub = await category("child", primary);
  const oldPrimary = await category("old-root");
  const oldSub = await category("old-child", oldPrimary);
  placeId = (await db.place.create({ data: {
    title: "Live", shortDesc: "Live", createdByUserId: owner.id, ownerBusinessId: businessId,
    status: "PUBLISHED", ageTags: [], visitFormats: [], activityTypes: [],
    primaryCategoryId: oldPrimary, subcategories: { create: { categoryId: oldSub, position: 0 } },
  } })).id;
  const revision = await getOrCreatePlaceRevision(placeId, owner);
  await assert.rejects(savePlaceRevisionDraft(revision.id, { title: "Intruder" }, stranger));
  await assert.rejects(savePlaceRevisionDraft(revision.id, { primaryCategoryId: primary, subcategoryIds: [oldSub] }, owner));
  const priceItems = { items: [{ id: "p1", label: "Услуга", price: "35", unit: "BYN" }], note: "По записи" };
  const proposal = { title: "New", primaryCategoryId: primary, subcategoryIds: [sub], priceItems,
    instagramHandle: "example.profile?igsh=test", instagramUrl: "https://instagram.com/example.profile?igsh=test",
    status: "APPROVED", placeId: "foreign", googleRating: 5 };
  const draft = await savePlaceRevisionDraft(revision.id, proposal, owner);
  assert.equal(draft.status, "DRAFT");
  assert.equal(draft.placeId, placeId);
  assert.equal(draft.instagramHandle, "example.profile");
  assert.deepEqual(draft.priceItems, priceItems);
  assert.equal((await db.place.findUniqueOrThrow({ where: { id: placeId } })).primaryCategoryId, oldPrimary);
  const reopened = await loadPlaceForWizard(placeId);
  assert.equal(reopened.placeForWizard?.primaryCategoryId, primary);
  assert.deepEqual(reopened.placeForWizard?.subcategories.map(item => item.categoryId), [sub]);
  assert.deepEqual(reopened.placeForWizard?.priceItems, priceItems);
  await submitPlaceRevisionForModeration(revision.id, owner);
  assert.equal((await db.place.findUniqueOrThrow({ where: { id: placeId } })).title, "Live");
  await approvePlaceRevision(revision.id, admin.id);
  const live = await db.place.findUniqueOrThrow({ where: { id: placeId }, include: { subcategories: true } });
  assert.equal(live.title, "New");
  assert.equal(live.primaryCategoryId, primary);
  assert.deepEqual(live.subcategories.map(item => item.categoryId), [sub]);
  assert.deepEqual(live.priceItems, priceItems);
  assert.equal(live.priceFrom, 35);
  assert.equal(live.priceTo, 35);
  assert.equal(live.instagramUrl, "https://instagram.com/example.profile");
  // A later old-style revision must not wipe categories/prices which it never edited.
  const second = await getOrCreatePlaceRevision(placeId, owner);
  await savePlaceRevisionDraft(second.id, { title: "Newer" }, owner);
  await submitPlaceRevisionForModeration(second.id, owner);
  await approvePlaceRevision(second.id, admin.id);
  const unchanged = await db.place.findUniqueOrThrow({ where: { id: placeId } });
  assert.equal(unchanged.primaryCategoryId, primary);
  assert.deepEqual(unchanged.priceItems, priceItems);
});

async function publishedPlace(data: Partial<Prisma.PlaceUncheckedCreateInput> = {}) {
  const place = await db.place.create({ data: {
    title: "Second", shortDesc: "Second", createdByUserId: owner.id, ownerBusinessId: businessId,
    status: "PUBLISHED", ageTags: [], visitFormats: [], activityTypes: [], ...data,
  } });
  extraPlaceIds.push(place.id);
  return place;
}
const moderationError = (code: string) => (error: unknown) =>
  error instanceof PlaceRevisionModerationError && error.code === code;

test("partial category edits are paired with the live taxonomy, not a stale one", async () => {
  const root = await category("partial-root");
  const first = await category("partial-first", root);
  const second = await category("partial-second", root);
  const otherRoot = await category("partial-other-root");
  const place = await publishedPlace({ primaryCategoryId: root, subcategories: { create: { categoryId: first, position: 0 } } });
  const revision = await getOrCreatePlaceRevision(place.id, owner);
  const saved = await savePlaceRevisionDraft(revision.id, { subcategoryIds: [second] }, owner);
  assert.equal(saved.primaryCategoryId, root);
  assert.deepEqual(saved.subcategoryIds, [second]);
  // The second partial edit continues from the saved pair, and never stores a mismatched one.
  await assert.rejects(savePlaceRevisionDraft(revision.id, { primaryCategoryId: otherRoot }, owner), PlaceRevisionValidationError);
  const kept = await db.placeRevision.findUniqueOrThrow({ where: { id: revision.id } });
  assert.equal(kept.primaryCategoryId, root);
  assert.deepEqual(kept.subcategoryIds, [second]);
});

test("malformed and oversized prices are rejected, legacy lists are stored canonically", async () => {
  const place = await publishedPlace();
  const revision = await getOrCreatePlaceRevision(place.id, owner);
  const item = { id: "p", label: "Билет", price: "10", unit: "BYN" };
  for (const priceItems of [
    "10 BYN", { items: "none", note: "" }, { items: [{ id: "p", label: "Билет", price: 10 }], note: "" },
    { items: Array.from({ length: 201 }, (_, i) => ({ ...item, id: `p${i}` })), note: "" },
    { items: [], note: "x".repeat(20_001) },
  ]) {
    await assert.rejects(savePlaceRevisionDraft(revision.id, { priceItems }, owner), PlaceRevisionValidationError);
  }
  assert.equal((await db.placeRevision.findUniqueOrThrow({ where: { id: revision.id } })).priceEdited, false);
  const saved = await savePlaceRevisionDraft(revision.id, { priceItems: [{ ...item, injected: true }] }, owner);
  assert.deepEqual(saved.priceItems, { items: [item], note: "" });
});

test("reopening the editor shows the proposed address and types, and a cleared site is removed", async () => {
  const place = await publishedPlace({ customAddress: "Старый адрес", lat: 53.9, website: "https://old.example", activityTypes: ["old"], floor: "1" });
  const revision = await getOrCreatePlaceRevision(place.id, owner);
  await savePlaceRevisionDraft(revision.id, {
    customAddress: "Новый адрес", lat: 53.95, floor: "2", activityTypes: ["new"], website: null,
  }, owner);
  const { placeForWizard } = await loadPlaceForWizard(place.id);
  assert.equal(placeForWizard?.customAddress, "Новый адрес");
  assert.equal(placeForWizard?.lat, 53.95);
  assert.equal(placeForWizard?.floor, "2");
  assert.deepEqual(placeForWizard?.activityTypes, ["new"]);
  await submitPlaceRevisionForModeration(revision.id, owner);
  await approvePlaceRevision(revision.id, admin.id, { placeId: place.id });
  const live = await db.place.findUniqueOrThrow({ where: { id: place.id } });
  assert.equal(live.website, null);
  assert.equal(live.customAddress, "Новый адрес");
});

test("manual location survives reopening and approval without restoring old Google binding", async () => {
  const place = await publishedPlace({
    formattedAddr: "ул. Старая, 10",
    shortAddress: "Старая",
    displayAddress: "ул. Старая, 10",
    lat: 53.9, lng: 27.5,
    locationSource: "GOOGLE", googlePlaceId: "synthetic-old-" + run,
    addressJson: [{ long_name: "Старая", types: ["route"] }],
    googleRating: 4.5, googleUserRatingsTotal: 7,
  });
  const revision = await getOrCreatePlaceRevision(place.id, owner);
  await savePlaceRevisionDraft(revision.id, {
    formattedAddr: "ул. Новая, 15, корпус 2",
    customAddress: "ул. Новая, 15, корпус 2",
    lat: 53.95, lng: 27.6,
    locationSource: "MANUAL", googlePlaceId: null, addressJson: null,
  }, owner);
  const reopened = await loadPlaceForWizard(place.id);
  assert.equal(reopened.placeForWizard?.formattedAddr, "ул. Новая, 15, корпус 2");
  assert.equal(reopened.placeForWizard?.googlePlaceId, null);
  assert.equal(reopened.placeForWizard?.lat, 53.95);
  assert.equal(reopened.placeForWizard?.lng, 27.6);
  assert.equal((await db.place.findUniqueOrThrow({ where: { id: place.id } })).googlePlaceId, "synthetic-old-" + run);
  await submitPlaceRevisionForModeration(revision.id, owner);
  await approvePlaceRevision(revision.id, admin.id);
  const live = await db.place.findUniqueOrThrow({ where: { id: place.id } });
  assert.equal(live.formattedAddr, "ул. Новая, 15, корпус 2");
  assert.equal(live.shortAddress, "Новая");
  assert.equal(live.displayAddress, live.formattedAddr);
  assert.equal(live.googlePlaceId, null);
  assert.equal(live.addressJson, null, "cleared Google components must not come back");
  assert.equal(live.googleRating, null);
  assert.equal(live.locationSource, "MANUAL");
  assert.equal(live.lat, 53.95);
  assert.equal(live.lng, 27.6);
});

test("a decision needs the right place and happens once", async () => {
  const place = await publishedPlace();
  const other = await publishedPlace();
  const revision = await getOrCreatePlaceRevision(place.id, owner);
  await submitPlaceRevisionForModeration(revision.id, owner);
  const wrong = { placeId: other.id };
  await assert.rejects(approvePlaceRevision(revision.id, admin.id, wrong), moderationError("NOT_FOUND"));
  await assert.rejects(rejectPlaceRevision(revision.id, admin.id, "нет", wrong), moderationError("NOT_FOUND"));
  await assert.rejects(requestPlaceRevisionChanges(revision.id, admin.id, "нет", wrong), moderationError("NOT_FOUND"));
  await assert.rejects(approvePlaceRevision("missing", admin.id), moderationError("NOT_FOUND"));
  assert.equal((await db.placeRevision.findUniqueOrThrow({ where: { id: revision.id } })).status, "PENDING");

  const target = { placeId: place.id };
  const results = await Promise.allSettled([
    approvePlaceRevision(revision.id, admin.id, target),
    rejectPlaceRevision(revision.id, admin.id, "нет", target),
    requestPlaceRevisionChanges(revision.id, admin.id, "доработать", target),
  ]);
  assert.equal(results.filter(result => result.status === "fulfilled").length, 1);
  for (const result of results) if (result.status === "rejected") assert.ok(moderationError("CONFLICT")(result.reason), String(result.reason));
  assert.equal(await db.moderationLog.count({ where: { entityId: place.id } }), 1);
});

test("moving to another city keeps the old address resolvable and avoids a taken slug", async () => {
  const country = await db.country.create({ data: { name: `rev-${run}`, slug: `rev-${run}` } });
  countryId = country.id;
  const makeCity = async (key: string) => {
    const city = await db.city.create({ data: { name: key, slug: `rev-${run}-${key}`, countryId: country.id } });
    cityIds.push(city.id);
    return city.id;
  };
  const from = await makeCity("from");
  const to = await makeCity("to");
  const slug = `moved-${run}`;
  await publishedPlace({ cityId: to, slug });
  const place = await publishedPlace({ cityId: from, slug });
  const revision = await getOrCreatePlaceRevision(place.id, owner);
  await savePlaceRevisionDraft(revision.id, { cityId: to }, owner);
  await submitPlaceRevisionForModeration(revision.id, owner);
  await approvePlaceRevision(revision.id, admin.id);
  const live = await db.place.findUniqueOrThrow({ where: { id: place.id } });
  assert.equal(live.cityId, to);
  assert.equal(live.slug, `${slug}-2`);
  assert.match(live.seoCanonicalUrl ?? "", new RegExp(`/rev-${run}-to/places/${slug}-2$`));
  assert.deepEqual(await findPlaceBySlugInCity(from, slug), { placeId: place.id, isRedirect: true });
  assert.equal(await getPublicPlaceRedirectPath(place.id), `/rev-${run}-to/places/${slug}-2`);

  // With the slug free in the new city it stays the same, so only the city may change.
  const free = `free-${run}`;
  const second = await publishedPlace({ cityId: from, slug: free });
  const secondRevision = await getOrCreatePlaceRevision(second.id, owner);
  await savePlaceRevisionDraft(secondRevision.id, { cityId: to }, owner);
  await submitPlaceRevisionForModeration(secondRevision.id, owner);
  await approvePlaceRevision(secondRevision.id, admin.id);
  assert.deepEqual(await findPlaceBySlugInCity(from, free), { placeId: second.id, isRedirect: true });
  assert.equal(await getPublicPlaceRedirectPath(second.id), `/rev-${run}-to/places/${free}`);
});

test("cleared fields stay cleared, offers follow the city and the owner account is notified", async () => {
  const from = cityIds[0]!;
  const to = cityIds[1]!;
  const place = await publishedPlace({ cityId: from, slug: `cleared-${run}`, description: "Было", floor: "2", unit: "14", unitLabel: "павильон" });
  const offer = await db.offer.create({ data: {
    title: "Кружок", placeId: place.id, cityId: from, slug: `offer-${run}`, kind: "EVENT",
    seoCanonicalUrl: "https://mamago.by/old", seoCanonicalSource: "AUTO",
  } });
  const revision = await getOrCreatePlaceRevision(place.id, owner);
  await savePlaceRevisionDraft(revision.id, { cityId: to, description: null, floor: null, unit: null, unitLabel: null }, owner);
  await submitPlaceRevisionForModeration(revision.id, owner);
  await approvePlaceRevision(revision.id, admin.id);

  const live = await db.place.findUniqueOrThrow({ where: { id: place.id } });
  assert.deepEqual([live.description, live.floor, live.unit, live.unitLabel], [null, null, null, null]);
  const moved = await db.offer.findUniqueOrThrow({ where: { id: offer.id } });
  assert.match(moved.seoCanonicalUrl ?? "", new RegExp(`/rev-${run}-to/offers/offer-${run}$`));
  const notification = await db.notification.findFirst({ where: { entityId: place.id, type: "PLACE_UPDATE_APPROVED" } });
  assert.equal(notification?.userId, owner.id);
});
