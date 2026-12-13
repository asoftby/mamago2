import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { PrismaClient } from "@prisma/client";
import { approvePlaceRevision, getOrCreatePlaceRevision, savePlaceRevisionDraft, submitPlaceRevisionForModeration } from "./placeRevision.service";
import { loadPlaceForWizard } from "@/lib/content-editor/loadPlaceForWizard";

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
const categories: string[] = [];

after(async () => {
  if (placeId) {
    await db.moderationLog.deleteMany({ where: { entityId: placeId } });
    await db.notification.deleteMany({ where: { entityId: placeId } });
    await db.place.delete({ where: { id: placeId } });
  }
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
