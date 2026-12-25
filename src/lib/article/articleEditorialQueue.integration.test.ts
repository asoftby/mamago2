import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import prisma from "@/lib/prisma";
import { ArticleAdminPutBodySchema, articleSaveInputFromPutBody } from "./articleAdminPutBody";
import { createArticleFromSaveInput, saveArticleDraft } from "./articleAdminService";
import { listArticlesForPublicationsIndex } from "./listArticlesForPublicationsIndex";

// Run only against a disposable, fully migrated PostgreSQL database.
const save = (fields: object) => articleSaveInputFromPutBody(ArticleAdminPutBodySchema.parse({
  title: "Evergreen queue test", slug: null, content: { version: 1, blocks: [] }, coverImageId: null,
  geoScope: "COUNTRY", cityId: null, regionId: null, status: "DRAFT", publishedAt: null, scheduledAt: null, noindex: false,
  ...fields,
}));

test("evergreen confirmation and stale references survive a real save and list", async () => {
  const suffix = randomUUID().slice(0, 8);
  const ids: string[] = [];
  let occasionId: string | null = null;
  let categoryId: string | null = null;
  try {
    const created = await createArticleFromSaveInput(save({ occasionId: null, evergreenConfirmed: true }));
    ids.push(created.id);
    assert.equal(created.evergreenConfirmed, true);
    // A client that does not know the field must not drop the decision.
    assert.equal((await saveArticleDraft(created.id, save({ occasionId: null }))).evergreenConfirmed, true);
    assert.equal((await saveArticleDraft(created.id, save({}))).evergreenConfirmed, true);
    assert.equal((await saveArticleDraft(created.id, save({ evergreenConfirmed: false }))).evergreenConfirmed, false);
    assert.equal((await saveArticleDraft(created.id, save({ evergreenConfirmed: true }))).evergreenConfirmed, true);

    const occasion = await prisma.occasion.create({ data: {
      name: `Test ${suffix}`, slug: `test-${suffix}`, type: "HOLIDAY", isActive: true,
      startsAt: new Date("2026-01-01T00:00:00Z"), endsAt: new Date("2026-01-31T00:00:00Z"),
    } });
    occasionId = occasion.id;
    const seasonal = await saveArticleDraft(created.id, save({ occasionId, seasonReviewStartsAt: occasion.startsAt!.toISOString(), evergreenConfirmed: true }));
    assert.equal(seasonal.evergreenConfirmed, false, "an occasion always replaces the evergreen decision");
    assert.equal((await saveArticleDraft(created.id, save({ occasionId: null, evergreenConfirmed: true }))).evergreenConfirmed, true);
    assert.equal((await saveArticleDraft(created.id, save({ occasionId: null, evergreenConfirmed: false }))).evergreenConfirmed, false);

    const category = await prisma.eventCategory.create({ data: { nameRu: `Test ${suffix}`, nameEn: `Test ${suffix}`, slug: `test-${suffix}`, publicationType: "ARTICLE" } });
    categoryId = category.id;
    const target = (status: "PUBLISHED" | "ARCHIVED") => prisma.article.create({ data: {
      title: `${status} ${suffix}`, slug: `${status.toLowerCase()}-${suffix}`, status, categoryId, contentJson: { version: 1, blocks: [] },
      publishedAt: new Date("2026-01-01T00:00:00Z"),
    } });
    const [live, archived] = [await target("PUBLISHED"), await target("ARCHIVED")];
    ids.push(live.id, archived.id);
    await prisma.article.update({ where: { id: created.id }, data: {
      status: "PUBLISHED", publishedAt: new Date("2026-01-01T00:00:00Z"),
      contentJson: { version: 1, blocks: [
        { type: "activityCard", entityType: "ARTICLE", entityId: live.id },
        { type: "text", text: `<a href="/minsk/blog/${archived.slug}">x</a><a href="/minsk/events/weekend">y</a>` },
      ] },
    } });
    const row = (await listArticlesForPublicationsIndex()).find((item) => item.id === created.id);
    assert.deepEqual(row?.staleReferences, [archived.title]);
    assert.equal(row?.editorialSeasonStatus, "UNCLASSIFIED");
  } finally {
    await prisma.article.deleteMany({ where: { id: { in: ids } } });
    if (categoryId) await prisma.eventCategory.delete({ where: { id: categoryId } });
    if (occasionId) await prisma.occasion.delete({ where: { id: occasionId } });
    await prisma.$disconnect();
  }
});

test("editorial-only occasion is dormant for events and reversible after an event save", async () => {
  const { getActivityOccasionBoosts, getOccasionBoostMap, getActivePublicOccasions, getActiveOccasionsForEditor } = await import("@/lib/discovery/occasions");
  const { syncActivityOccasions } = await import("@/lib/business/syncActivityOccasions");
  const { journalSeasonOccasionWhere } = await import("@/lib/discovery/occasionUtils");
  const tag = `editorial-${randomUUID()}`;
  const now = new Date("2026-12-15T12:00:00Z");
  const owner = await prisma.user.create({ data: { email: `${tag}@example.invalid` } });
  let occasionId: string | undefined;
  try {
    const occasion = await prisma.occasion.create({ data: { name: tag, slug: tag, type: "SEASON", boostScore: 37, startsAt: new Date("2026-12-01"), endsAt: new Date("2027-03-01") } });
    occasionId = occasion.id;
    const activity = await prisma.activity.create({ data: { ownerUserId: owner.id, title: tag, shortDesc: tag, type: "EVENT", scheduleMode: "ALWAYS" } });
    const other = await prisma.activity.create({ data: { ownerUserId: owner.id, title: tag, shortDesc: tag, type: "EVENT", scheduleMode: "ALWAYS" } });
    await syncActivityOccasions(activity.id, [occasion.id]);
    assert.equal((await getActivityOccasionBoosts([activity.id], now)).get(activity.id), 37);
    await prisma.occasion.update({ where: { id: occasion.id }, data: { editorialOnly: true } });
    assert.equal((await getActivityOccasionBoosts([activity.id], now)).has(activity.id), false);
    assert.equal((await getOccasionBoostMap(now)).has(occasion.id), false);
    assert.equal((await getActivePublicOccasions(now)).some(o => o.slug === tag), false);
    assert.equal((await getActiveOccasionsForEditor(now)).some(o => o.id === occasion.id), false);
    assert.equal(await prisma.occasion.count({ where: { ...journalSeasonOccasionWhere(now), id: occasion.id } }), 1);
    await syncActivityOccasions(activity.id, []);
    await syncActivityOccasions(other.id, [occasion.id]);
    assert.equal(await prisma.activityOccasion.count({ where: { occasionId: occasion.id, activityId: activity.id } }), 1);
    assert.equal(await prisma.activityOccasion.count({ where: { occasionId: occasion.id, activityId: other.id } }), 0);
    await prisma.occasion.update({ where: { id: occasion.id }, data: { editorialOnly: false } });
    assert.equal((await getActivityOccasionBoosts([activity.id], now)).get(activity.id), 37);
    assert.equal((await getActivePublicOccasions(now)).some(o => o.slug === tag), true);
  } finally {
    await prisma.activity.deleteMany({ where: { ownerUserId: owner.id } });
    if (occasionId) await prisma.occasion.delete({ where: { id: occasionId } });
    await prisma.user.delete({ where: { id: owner.id } });
    await prisma.$disconnect();
  }
});
