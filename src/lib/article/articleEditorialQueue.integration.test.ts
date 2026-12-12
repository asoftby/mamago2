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
