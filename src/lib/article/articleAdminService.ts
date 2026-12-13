import type { ContentStatus, GeoScope } from "@prisma/client";
import { Prisma } from "@prisma/client";
import prisma, { searchIndexer } from "@/lib/prisma";
import type {
  ArticleEditorSnapshot,
  ArticleLinkedItemInput,
  ArticleLinkedItemSnapshot,
  ArticleSaveInput,
} from "@/lib/article/articleAdminTypes";
import {
  parseArticleContentJson,
  normalizeLegacyArticleInfoBlocks,
  serializeArticleContent,
} from "@/lib/publications/articleMvp";
import { resolveArticleSlugOnSaveInTransaction } from "@/lib/slug/resolvePublicationSlug";
import { syncArticleCanonicalInTransaction } from "@/lib/seo/syncEntityCanonical";
import { createRequestPerf } from "@/server/utils/requestPerf";
import {
  assertArticleGeoScope,
  isPublishLikeStatus,
} from "@/lib/article/articleGeoScopeValidation";
import { syncArticleMediaUsage } from "@/server/services/media/media-usage.service";
import { canonicalizeArticleMedia } from "@/server/media/mediaNaming";
import {
  runArticleCriticalWrite,
  runBestEffortArticleEffect,
} from "@/lib/article/articleWriteAtomicity";
import { assertArticleCategorySelectionShape } from "@/lib/article/articleCategorySelection";
import { assertArticleGeographyTargetShape, geographyTargetKey, type ArticleGeographyTargetInput } from "@/lib/article/articleGeographyTargets";
import { BREAKING_NEWS_SUBTITLE } from "@/lib/publications/breakingNewsArticle";
import {
  assertCollectionItemCount,
  assertJournalExpiryShape,
  assertJournalLinkedItemsShape,
  resolvePublishTimestamps,
  resolveJournalExpiresAt,
} from "@/lib/journal/publicationType";

import { PUBLIC_DISCOVERY_OCCASION_TYPES } from "@/lib/discovery/occasionUtils";

export type { ArticleEditorSnapshot, ArticleSaveInput } from "@/lib/article/articleAdminTypes";
export {
  buildEmptyArticleEditorSnapshot,
  buildEmptyBreakingNewsEditorSnapshot,
} from "@/lib/article/articleEditorEmptySnapshots";

function toSnapshot(row: {
  id: string;
  title: string;
  slug: string | null;
  subtitle: string | null;
  excerpt: string | null;
  contentJson: unknown;
  heroImage: string | null;
  coverImageId: string | null;
  coverImage: { publicUrl: string | null } | null;
  authorUserId: string | null;
  authorLabel: string | null;
  cityContext: string | null;
  categoryId: string | null;
  occasionId: string | null;
  seasonReviewedForStart: Date | null;
  evergreenConfirmedAt: Date | null;
  additionalCategoryLinks: Array<{ categoryId: string }>;
  additionalGeographyTargets: Array<{ type: "CITY" | "REGION"; cityId: string | null; regionId: string | null }>;
  geoScope: GeoScope | null;
  cityId: string | null;
  regionId: string | null;
  status: ContentStatus;
  publishedAt: Date | null;
  scheduledAt: Date | null;
  seoTitle: string | null;
  seoDescription: string | null;
  seoCanonicalUrl: string | null;
  seoOgTitle: string | null;
  seoOgDescription: string | null;
  seoOgImage: string | null;
  seoImageId: string | null;
  seoImageAsset: { publicUrl: string | null } | null;
  seoRobots: string | null;
  noindex: boolean;
  tags: Array<{ id: string }>;
  publicationType: ArticleEditorSnapshot["publicationType"];
  featured: boolean;
  pinned: boolean;
  expiresAt: Date | null;
  linkedItems: ArticleLinkedItemSnapshot[];
  views: number;
  updatedAt: Date;
}): ArticleEditorSnapshot {
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    subtitle: row.subtitle,
    excerpt: row.excerpt,
    content: (() => {
      const content = parseArticleContentJson(row.contentJson);
      return { ...content, blocks: normalizeLegacyArticleInfoBlocks(content.blocks) };
    })(),
    heroImage: row.heroImage,
    coverImageId: row.coverImageId,
    coverImageUrl: row.coverImage?.publicUrl ?? null,
    authorUserId: row.authorUserId,
    authorLabel: row.authorLabel,
    cityContext: row.cityContext,
    categoryId: row.categoryId,
    occasionId: row.occasionId,
    seasonReviewedForStart: row.seasonReviewedForStart?.toISOString() ?? null,
    evergreenConfirmed: row.evergreenConfirmedAt !== null,
    additionalCategoryIds: row.additionalCategoryLinks.map((link) => link.categoryId),
    additionalGeographyTargets: row.additionalGeographyTargets.map((target) => target.type === "CITY"
      ? { type: "CITY", cityId: target.cityId as string }
      : { type: "REGION", regionId: target.regionId as string }),
    geoScope: row.geoScope,
    cityId: row.cityId,
    regionId: row.regionId,
    status: row.status,
    publishedAt: row.publishedAt?.toISOString() ?? null,
    scheduledAt: row.scheduledAt?.toISOString() ?? null,
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
    seoCanonicalUrl: row.seoCanonicalUrl,
    seoOgTitle: row.seoOgTitle,
    seoOgDescription: row.seoOgDescription,
    seoOgImage: row.seoOgImage,
    seoImageId: row.seoImageId,
    seoImageUrl: row.seoImageAsset?.publicUrl ?? null,
    seoRobots: row.seoRobots,
    noindex: row.noindex,
    tagIds: row.tags.map((tag) => tag.id),
    publicationType: row.publicationType,
    featured: row.featured,
    pinned: row.pinned,
    expiresAt: row.expiresAt?.toISOString() ?? null,
    linkedItems: row.linkedItems,
    views: row.views,
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Только колонки из первичной таблицы Article (route_article_seo).
 * coverImageId, cityContext, scheduledAt, seoImageId — из article_mvp_editorial_fields; через $queryRaw.
 */
const articleSelect = {
  id: true,
  title: true,
  slug: true,
  subtitle: true,
  excerpt: true,
  contentJson: true,
  heroImage: true,
  status: true,
  publishedAt: true,
  seoTitle: true,
  seoDescription: true,
  seoCanonicalUrl: true,
  seoOgTitle: true,
  seoOgDescription: true,
  seoOgImage: true,
  seoRobots: true,
  geoScope: true,
  cityId: true,
  regionId: true,
  categoryId: true,
  occasionId: true,
  seasonReviewedForStart: true,
  evergreenConfirmedAt: true,
  additionalCategoryLinks: {
    orderBy: { position: "asc" as const },
    select: { categoryId: true },
  },
  additionalGeographyTargets: {
    orderBy: { position: "asc" as const },
    select: { type: true, cityId: true, regionId: true },
  },
  tags: {
    select: { id: true },
  },
  publicationType: true,
  featured: true,
  pinned: true,
  expiresAt: true,
  linkedItems: {
    orderBy: { position: "asc" as const },
    select: {
      kind: true,
      activityId: true,
      offerId: true,
      linkedArticleId: true,
      activity: { select: { title: true } },
      offer: { select: { title: true } },
      linkedArticle: { select: { title: true } },
    },
  },
  updatedAt: true,
} as const;

type LinkedItemRow = {
  kind: ArticleLinkedItemInput["kind"];
  activityId: string | null;
  offerId: string | null;
  linkedArticleId: string | null;
  activity: { title: string } | null;
  offer: { title: string } | null;
  linkedArticle: { title: string } | null;
};

function toLinkedItemSnapshot(row: LinkedItemRow): ArticleLinkedItemSnapshot {
  if (row.kind === "EVENT") return { kind: "EVENT", id: row.activityId ?? "", title: row.activity?.title ?? null };
  if (row.kind === "OFFER") return { kind: "OFFER", id: row.offerId ?? "", title: row.offer?.title ?? null };
  return { kind: "ARTICLE", id: row.linkedArticleId ?? "", title: row.linkedArticle?.title ?? null };
}

function linkedItemCreateData(item: ArticleLinkedItemInput, position: number) {
  return {
    kind: item.kind,
    position,
    activityId: item.kind === "EVENT" ? item.id : null,
    offerId: item.kind === "OFFER" ? item.id : null,
    linkedArticleId: item.kind === "ARTICLE" ? item.id : null,
  };
}

/** Объекты элементов должны существовать (событие — Activity типа EVENT). */
async function assertLinkedItemsExist(
  tx: Prisma.TransactionClient,
  items: ArticleLinkedItemInput[],
): Promise<void> {
  const ids = (kind: ArticleLinkedItemInput["kind"]) => items.filter((i) => i.kind === kind).map((i) => i.id);
  const [events, offers, articles] = await Promise.all([
    ids("EVENT").length ? tx.activity.findMany({ where: { id: { in: ids("EVENT") }, type: "EVENT" }, select: { id: true } }) : [],
    ids("OFFER").length ? tx.offer.findMany({ where: { id: { in: ids("OFFER") } }, select: { id: true } }) : [],
    ids("ARTICLE").length ? tx.article.findMany({ where: { id: { in: ids("ARTICLE") } }, select: { id: true } }) : [],
  ]);
  const found = new Set([
    ...events.map((r) => `EVENT:${r.id}`),
    ...offers.map((r) => `OFFER:${r.id}`),
    ...articles.map((r) => `ARTICLE:${r.id}`),
  ]);
  if (items.some((i) => !found.has(`${i.kind}:${i.id}`))) {
    throw new Error("Некоторые элементы подборки не найдены");
  }
}

/** Тип при создании: явный, иначе по маркеру редактора новостей. */
function resolveCreatePublicationType(input: ArticleSaveInput): ArticleEditorSnapshot["publicationType"] {
  if (input.publicationType) return input.publicationType;
  return input.subtitle === BREAKING_NEWS_SUBTITLE ? "BREAKING_NEWS" : "ARTICLE";
}

/**
 * Approval belongs to one calendar season (occasion.startsAt).
 * Editing text or moving next year's occasion dates never silently renews it.
 */
async function resolveArticleSeasonalFields(
  input: ArticleSaveInput,
  publicationType: ArticleEditorSnapshot["publicationType"],
  previous?: { occasionId: string | null; evergreenConfirmedAt: Date | null },
): Promise<{ occasionId?: string | null; seasonReviewedForStart?: Date | null; evergreenConfirmedAt?: Date | null }> {
  if (publicationType === "BREAKING_NEWS") {
    if (input.occasionId) throw new Error("Повод доступен только для статей и подборок");
    return { occasionId: null, seasonReviewedForStart: null, evergreenConfirmedAt: null };
  }
  const occasionId = input.occasionId === undefined ? previous?.occasionId ?? null : input.occasionId;
  if (input.occasionId === undefined && (occasionId !== null || input.evergreenConfirmed === undefined)) return {};
  if (occasionId === null) {
    return {
      occasionId: null,
      seasonReviewedForStart: null,
      ...(input.evergreenConfirmed === undefined ? {} : {
        evergreenConfirmedAt: input.evergreenConfirmed ? previous?.evergreenConfirmedAt ?? new Date() : null,
      }),
    };
  }
  if (previous?.occasionId === occasionId && !input.seasonReviewRequested) {
    return { occasionId, evergreenConfirmedAt: null };
  }
  const occasion = await prisma.occasion.findUnique({
    where: { id: occasionId },
    select: { id: true, type: true, isActive: true, startsAt: true, endsAt: true },
  });
  if (!occasion || !occasion.isActive || !PUBLIC_DISCOVERY_OCCASION_TYPES.includes(occasion.type)
    || !occasion.startsAt || !occasion.endsAt) {
    throw new Error("Выберите действующий календарный повод с датами");
  }
  // A period change between editor load and save must not silently approve a new season.
  if (!input.seasonReviewStartsAt || new Date(input.seasonReviewStartsAt).getTime() !== occasion.startsAt.getTime()) {
    throw new Error("Период повода изменился. Обновите редактор и подтвердите актуальность повторно");
  }
  return { occasionId: occasion.id, seasonReviewedForStart: occasion.startsAt, evergreenConfirmedAt: null };
}

function assertRequiredJournalCategory(
  categoryId: string | null,
  publicationType: ArticleEditorSnapshot["publicationType"],
): void {
  if (publicationType !== "BREAKING_NEWS" && !categoryId) {
    throw new Error("Для публикации статьи обязательно выберите раздел журнала");
  }
}

async function assertArticleCategoryValid(categoryId: string | null): Promise<void> {
  if (!categoryId) return;
  const category = await prisma.eventCategory.findFirst({
    where: {
      id: categoryId,
      publicationType: "ARTICLE",
      isActive: true,
      archivedAt: null,
      parentId: null,
    },
    select: { id: true },
  });
  if (!category) {
    throw new Error("Выберите действительную категорию статьи");
  }
}

async function assertAdditionalCategoriesValid(
  tx: Prisma.TransactionClient,
  primaryCategoryId: string | null,
  additionalCategoryIds: string[],
  existingIds: Set<string>,
): Promise<void> {
  assertArticleCategorySelectionShape(primaryCategoryId, additionalCategoryIds);
  if (additionalCategoryIds.length === 0) return;
  const categories = await tx.eventCategory.findMany({
    where: { id: { in: additionalCategoryIds } },
    select: { id: true, publicationType: true, isActive: true, archivedAt: true, parentId: true },
  });
  const byId = new Map(categories.map((category) => [category.id, category]));
  const invalid = additionalCategoryIds.some((id) => {
    const category = byId.get(id);
    if (!category || category.publicationType !== "ARTICLE" || category.parentId !== null) return true;
    return (!category.isActive || category.archivedAt !== null) && !existingIds.has(id);
  });
  if (invalid) throw new Error("Выберите действительные дополнительные категории статьи");
}

async function assertAdditionalGeographyTargetsValid(
  tx: Prisma.TransactionClient,
  targets: ArticleGeographyTargetInput[],
  primary: { geoScope: GeoScope | null; cityId: string | null; regionId: string | null },
  existingKeys: Set<string> = new Set(),
): Promise<void> {
  assertArticleGeographyTargetShape(targets, primary);
  const cityIds = targets.filter((t): t is Extract<ArticleGeographyTargetInput, { type: "CITY" }> => t.type === "CITY").map((t) => t.cityId);
  const regionIds = targets.filter((t): t is Extract<ArticleGeographyTargetInput, { type: "REGION" }> => t.type === "REGION").map((t) => t.regionId);
  const [cities, regions] = await Promise.all([
    tx.city.findMany({ where: { id: { in: cityIds } }, select: { id: true, isActive: true, isLegacyNonCity: true } }),
    tx.region.findMany({ where: { id: { in: regionIds } }, select: { id: true, isActive: true } }),
  ]);
  const validCityIds = new Set(cities.filter((city) => (city.isActive && !city.isLegacyNonCity) || existingKeys.has(`CITY:${city.id}`)).map((city) => city.id));
  const validRegionIds = new Set(regions.filter((region) => region.isActive || existingKeys.has(`REGION:${region.id}`)).map((region) => region.id));
  if (cityIds.some((id) => !validCityIds.has(id)) || regionIds.some((id) => !validRegionIds.has(id))) {
    throw new Error("Выберите действительные дополнительные города и регионы");
  }
}

function resolvedGeoScope(input: ArticleSaveInput): {
  geoScope: GeoScope | null | undefined;
  cityId: string | null | undefined;
  regionId: string | null | undefined;
} {
  if (input.geoScope === undefined) {
    return { geoScope: undefined, cityId: undefined, regionId: undefined };
  }
  if (input.geoScope === null) {
    return { geoScope: null, cityId: null, regionId: null };
  }
  if (input.geoScope === "COUNTRY") {
    return { geoScope: "COUNTRY", cityId: null, regionId: null };
  }
  if (input.geoScope === "REGION") {
    return { geoScope: "REGION", cityId: null, regionId: input.regionId?.trim() || null };
  }
  return { geoScope: "CITY", cityId: input.cityId?.trim() || null, regionId: null };
}

async function resolveCityContextForGeo(
  input: ArticleSaveInput,
  resolved: ReturnType<typeof resolvedGeoScope>,
): Promise<string | null> {
  if (resolved.geoScope !== "CITY") return null;
  if (!resolved.cityId) return input.cityContext;
  const city = await prisma.city.findUnique({
    where: { id: resolved.cityId },
    select: { slug: true },
  });
  return city?.slug ?? input.cityContext;
}

async function fetchArticleGeoScope(
  id: string,
): Promise<{ geoScope: GeoScope | null; cityId: string | null; regionId: string | null }> {
  const row = await prisma.article.findUnique({
    where: { id },
    select: { geoScope: true, cityId: true, regionId: true },
  });
  if (!row) throw new Error("Article not found");
  return row;
}

function assertGeoScopeValidForPublish(
  geoScope: GeoScope | null,
  cityId: string | null,
  regionId: string | null,
): void {
  assertArticleGeoScope({ geoScope, cityId, regionId, strict: true });
}

function assertGeoScopeValidForSave(
  status: ContentStatus,
  geoScope: GeoScope | null,
  cityId: string | null,
  regionId: string | null,
): void {
  assertArticleGeoScope({
    geoScope,
    cityId,
    regionId,
    strict: isPublishLikeStatus(status),
  });
}

async function fetchArticleMvpEditorialColumns(id: string): Promise<{
  coverImageId: string | null;
  cityContext: string | null;
  scheduledAt: Date | null;
  seoImageId: string | null;
}> {
  const [coverImageId, cityContext, scheduledAt, seoImageId] = await Promise.all([
    prisma.$queryRaw<Array<{ coverImageId: string | null }>>(
      Prisma.sql`SELECT "coverImageId" FROM "Article" WHERE id = ${id} LIMIT 1`,
    )
      .then((rows) => rows[0]?.coverImageId ?? null)
      .catch(() => null),
    prisma.$queryRaw<Array<{ cityContext: string | null }>>(
      Prisma.sql`SELECT "cityContext" FROM "Article" WHERE id = ${id} LIMIT 1`,
    )
      .then((rows) => rows[0]?.cityContext ?? null)
      .catch(() => null),
    prisma.$queryRaw<Array<{ scheduledAt: Date | null }>>(
      Prisma.sql`SELECT "scheduledAt" FROM "Article" WHERE id = ${id} LIMIT 1`,
    )
      .then((rows) => rows[0]?.scheduledAt ?? null)
      .catch(() => null),
    prisma.$queryRaw<Array<{ seoImageId: string | null }>>(
      Prisma.sql`SELECT "seoImageId" FROM "Article" WHERE id = ${id} LIMIT 1`,
    )
      .then((rows) => rows[0]?.seoImageId ?? null)
      .catch(() => null),
  ]);
  return { coverImageId, cityContext, scheduledAt, seoImageId };
}

/** noindex / views из миграции article_mvp_editorial_fields — на старой БД колонок может не быть. */
async function fetchArticleNoindexAndViews(
  id: string,
): Promise<{ noindex: boolean; views: number }> {
  try {
    const r = await prisma.$queryRaw<Array<{ noindex: boolean; views: bigint | number | null }>>(
      Prisma.sql`SELECT "noindex", views FROM "Article" WHERE id = ${id} LIMIT 1`,
    );
    const row = r[0];
    return {
      noindex: row?.noindex ?? false,
      views: Number(row?.views ?? 0),
    };
  } catch {
    return { noindex: false, views: 0 };
  }
}

async function fetchArticleAuthorFields(
  id: string,
): Promise<{ authorUserId: string | null; authorLabel: string | null }> {
  try {
    const r = await prisma.$queryRaw<Array<{ authorUserId: string | null; authorLabel: string | null }>>(
      Prisma.sql`SELECT "authorUserId", "authorLabel" FROM "Article" WHERE id = ${id} LIMIT 1`,
    );
    const row = r[0];
    return { authorUserId: row?.authorUserId ?? null, authorLabel: row?.authorLabel ?? null };
  } catch {
    try {
      const r = await prisma.$queryRaw<Array<{ authorLabel: string | null }>>(
        Prisma.sql`SELECT "authorLabel" FROM "Article" WHERE id = ${id} LIMIT 1`,
      );
      return { authorUserId: null, authorLabel: r[0]?.authorLabel ?? null };
    } catch {
      return { authorUserId: null, authorLabel: null };
    }
  }
}

export async function getArticleForEditor(id: string): Promise<ArticleEditorSnapshot | null> {
  const perf = createRequestPerf("save-article:service:get");
  const row = await prisma.article.findUnique({
    where: { id },
    select: articleSelect,
  });
  perf.mark("db");
  if (!row) return null;
  const [mvp, author, nv] = await Promise.all([
    fetchArticleMvpEditorialColumns(id),
    fetchArticleAuthorFields(id),
    fetchArticleNoindexAndViews(id),
  ]);
  perf.mark("editorial");
  const [coverImageUrl, seoImageUrl] = await Promise.all([
    resolveMediaUrl(mvp.coverImageId),
    resolveMediaUrl(mvp.seoImageId),
  ]);
  perf.mark("media");
  const snapshot = toSnapshot({
    ...row,
    linkedItems: row.linkedItems.map(toLinkedItemSnapshot),
    coverImageId: mvp.coverImageId,
    coverImage: mvp.coverImageId ? { publicUrl: coverImageUrl } : null,
    cityContext: mvp.cityContext,
    scheduledAt: mvp.scheduledAt,
    seoImageId: mvp.seoImageId,
    seoImageAsset: mvp.seoImageId ? { publicUrl: seoImageUrl } : null,
    ...author,
    ...nv,
  });
  perf.mark("serialize");
  perf.log({ articleId: id });
  return snapshot;
}

async function resolveMediaUrl(id: string | null): Promise<string | null> {
  if (!id) return null;
  const m = await prisma.mediaAsset.findUnique({
    where: { id },
    select: { publicUrl: true },
  });
  return m?.publicUrl ?? null;
}

async function runArticleDerivedSideEffects(
  articleId: string,
  options: { allowPublishedMediaRename: boolean },
): Promise<void> {
  // Prisma transaction hooks can enqueue before commit; this final queued
  // rebuild is guaranteed to observe the committed Article state.
  await runBestEffortArticleEffect("search-index", articleId, async () => {
    await searchIndexer.upsertArticle(articleId);
  });
  await runBestEffortArticleEffect("media-usage", articleId, async () => {
    await syncArticleMediaUsage(articleId);
  });
  await runBestEffortArticleEffect("media-canonicalization", articleId, async () => {
    const results = await canonicalizeArticleMedia(articleId, {
      allowPublished: options.allowPublishedMediaRename,
    });
    for (const result of results) {
      if (result.action === "skip-error") {
        console.error("[article-save:media-canonicalization]", articleId, result);
      }
    }
  });
}

/** Первая запись статьи в БД (после явного «Сохранить» / «Опубликовать»). */
export async function createArticleFromSaveInput(input: ArticleSaveInput): Promise<ArticleEditorSnapshot> {
  const perf = createRequestPerf("save-article:service:create");
  const coverUrl = await resolveMediaUrl(input.coverImageId);
  perf.mark("media");
  const publishedAt = input.publishedAt ? new Date(input.publishedAt) : null;
  const scheduledAt = input.scheduledAt ? new Date(input.scheduledAt) : null;
  const seoOgImageResolved = coverUrl ?? null;
  const resolvedGeo = resolvedGeoScope(input);
  const cityContext = await resolveCityContextForGeo(input, resolvedGeo);

  assertGeoScopeValidForSave(
    input.status,
    resolvedGeo.geoScope ?? null,
    resolvedGeo.cityId ?? null,
    resolvedGeo.regionId ?? null,
  );
  const publicationType = resolveCreatePublicationType(input);
  const seasonalFields = await resolveArticleSeasonalFields(input, publicationType);
  if (isPublishLikeStatus(input.status)) assertRequiredJournalCategory(input.categoryId, publicationType);
  await assertArticleCategoryValid(input.categoryId);
  const linkedItems = input.linkedItems ?? [];
  const expiresAt = resolveJournalExpiresAt({
    publicationType,
    expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
    // Публикуемая новость без явной даты получает срок от текущего момента.
    publishedAt: publishedAt ?? (isPublishLikeStatus(input.status) ? new Date() : null),
  });
  assertJournalExpiryShape({ publicationType, expiresAt, publishedAt, publishLike: isPublishLikeStatus(input.status) });
  assertJournalLinkedItemsShape({ publicationType, items: linkedItems });

  const created = await runArticleCriticalWrite(prisma, async (tx) => {
    await assertLinkedItemsExist(tx, linkedItems);
    const additionalCategoryIds = input.additionalCategoryIds ?? [];
    const additionalGeographyTargets = input.additionalGeographyTargets ?? [];
    await assertAdditionalCategoriesValid(tx, input.categoryId, additionalCategoryIds, new Set());
    await assertAdditionalGeographyTargetsValid(tx, additionalGeographyTargets, {
      geoScope: resolvedGeo.geoScope ?? null, cityId: resolvedGeo.cityId ?? null, regionId: resolvedGeo.regionId ?? null,
    });
    const row = await tx.article.create({
      data: {
        title: input.title,
        subtitle: publicationType === "BREAKING_NEWS" ? BREAKING_NEWS_SUBTITLE : (input.subtitle === BREAKING_NEWS_SUBTITLE ? null : input.subtitle),
        excerpt: input.excerpt,
        contentJson: serializeArticleContent(input.content) as object,
        heroImage: coverUrl,
        status: input.status,
        publishedAt,
        scheduledAt,
        seoTitle: input.seoTitle,
        seoDescription: input.seoDescription,
        seoCanonicalUrl: input.seoCanonicalUrl,
        seoOgTitle: input.seoOgTitle,
        seoOgDescription: input.seoOgDescription,
        seoOgImage: seoOgImageResolved,
        seoRobots: input.noindex ? "noindex, nofollow" : input.seoRobots,
        authorUserId: input.authorUserId,
        authorLabel: input.authorLabel,
        coverImageId: input.coverImageId,
        cityContext,
        geoScope: resolvedGeo.geoScope,
        cityId: resolvedGeo.cityId,
        regionId: resolvedGeo.regionId,
        categoryId: input.categoryId,
        ...seasonalFields,
        additionalCategoryLinks: additionalCategoryIds.length
          ? { create: additionalCategoryIds.map((categoryId, position) => ({ categoryId, position })) }
          : undefined,
        additionalGeographyTargets: additionalGeographyTargets.length ? {
          create: additionalGeographyTargets.map((target, position) => ({ ...target, position })),
        } : undefined,
        noindex: input.noindex,
        publicationType,
        featured: input.featured ?? false,
        pinned: input.pinned ?? false,
        expiresAt,
        linkedItems: linkedItems.length
          ? { create: linkedItems.map((item, position) => linkedItemCreateData(item, position)) }
          : undefined,
        tags:
          input.tagIds && input.tagIds.length > 0
            ? { connect: input.tagIds.map((id) => ({ id })) }
            : undefined,
      },
      select: { id: true },
    });
    await resolveArticleSlugOnSaveInTransaction(tx, row.id, input.title, input.slug);
    await syncArticleCanonicalInTransaction(tx, row.id);
    return row;
  });
  perf.mark("db");

  await runArticleDerivedSideEffects(created.id, { allowPublishedMediaRename: true });
  perf.mark("seo");

  const next = await getArticleForEditor(created.id);
  if (!next) throw new Error("Article missing after create");
  perf.mark("response");
  perf.log({ articleId: created.id, status: input.status });
  return next;
}

export async function saveArticleDraft(
  id: string,
  input: ArticleSaveInput,
): Promise<ArticleEditorSnapshot> {
  const perf = createRequestPerf("save-article:service:update");
  const previous = await prisma.article.findUnique({
    where: { id },
    select: { status: true, publicationType: true, occasionId: true, evergreenConfirmedAt: true, expiresAt: true, _count: { select: { linkedItems: true } } },
  });
  if (!previous) throw new Error("Article not found");
  const resolvedGeo = resolvedGeoScope(input);
  const currentGeo = await fetchArticleGeoScope(id);
  const effectiveGeoScope =
    resolvedGeo.geoScope !== undefined ? resolvedGeo.geoScope : currentGeo.geoScope;
  const effectiveCityId =
    resolvedGeo.geoScope !== undefined ? (resolvedGeo.cityId ?? null) : currentGeo.cityId;
  const effectiveRegionId =
    resolvedGeo.geoScope !== undefined ? (resolvedGeo.regionId ?? null) : currentGeo.regionId;

  assertGeoScopeValidForSave(
    input.status,
    effectiveGeoScope,
    effectiveCityId,
    effectiveRegionId,
  );
  await assertArticleCategoryValid(input.categoryId);

  const [coverUrl, editorial] = await Promise.all([
    resolveMediaUrl(input.coverImageId),
    fetchArticleMvpEditorialColumns(id),
  ]);
  perf.mark("media");
  /** Legacy `seoImageId` в БД не трогаем; OG-картинка = обложка, иначе старый отдельный SEO-ассет */
  const legacySeoOgUrl = await resolveMediaUrl(editorial.seoImageId);
  perf.mark("legacy-media");
  const seoOgImageResolved = coverUrl ?? legacySeoOgUrl ?? null;

  const publishedAt = input.publishedAt ? new Date(input.publishedAt) : null;
  const scheduledAt = input.scheduledAt ? new Date(input.scheduledAt) : null;
  const cityContext =
    resolvedGeo.geoScope !== undefined
      ? await resolveCityContextForGeo(input, resolvedGeo)
      : input.cityContext;

  const publicationType = input.publicationType ?? previous.publicationType;
  const seasonalFields = await resolveArticleSeasonalFields(input, publicationType, previous);
  if (isPublishLikeStatus(input.status)) assertRequiredJournalCategory(input.categoryId, publicationType);
  const expiresAt = resolveJournalExpiresAt({
    publicationType,
    expiresAt: input.expiresAt !== undefined
      ? (input.expiresAt ? new Date(input.expiresAt) : null)
      : previous.expiresAt,
    publishedAt: publishedAt ?? (isPublishLikeStatus(input.status) ? new Date() : null),
  });
  assertJournalExpiryShape({ publicationType, expiresAt, publishedAt, publishLike: isPublishLikeStatus(input.status) });
  if (input.linkedItems !== undefined) {
    assertJournalLinkedItemsShape({ articleId: id, publicationType, items: input.linkedItems });
  } else if (publicationType === "COLLECTION") {
    // Элементы не передавались — проверяем уже сохранённые.
    assertCollectionItemCount(publicationType, previous._count.linkedItems);
  }

  await runArticleCriticalWrite(prisma, async (tx) => {
    if (input.linkedItems !== undefined) await assertLinkedItemsExist(tx, input.linkedItems);
    const additionalCategoryIds = input.additionalCategoryIds;
    const additionalGeographyTargets = input.additionalGeographyTargets;
    if (additionalCategoryIds !== undefined) {
      const existingLinks = await tx.articleCategoryLink.findMany({
        where: { articleId: id },
        select: { categoryId: true },
      });
      await assertAdditionalCategoriesValid(
        tx,
        input.categoryId,
        additionalCategoryIds,
        new Set(existingLinks.map((link) => link.categoryId)),
      );
    }
    if (additionalGeographyTargets !== undefined) {
      const existingGeographyTargets = await tx.articleGeographyTarget.findMany({
        where: { articleId: id }, select: { type: true, cityId: true, regionId: true },
      });
      await assertAdditionalGeographyTargetsValid(tx, additionalGeographyTargets, {
        geoScope: effectiveGeoScope, cityId: effectiveCityId, regionId: effectiveRegionId,
      }, new Set(existingGeographyTargets.map((target) => geographyTargetKey(target.type === "CITY"
        ? { type: "CITY", cityId: target.cityId as string }
        : { type: "REGION", regionId: target.regionId as string }))));
    }
    await tx.article.update({
      where: { id },
      data: {
        title: input.title,
        subtitle: publicationType === "BREAKING_NEWS" ? BREAKING_NEWS_SUBTITLE : (input.subtitle === BREAKING_NEWS_SUBTITLE ? null : input.subtitle),
        excerpt: input.excerpt,
        contentJson: serializeArticleContent(input.content) as object,
        heroImage: coverUrl,
        coverImageId: input.coverImageId,
        status: input.status,
        publishedAt,
        scheduledAt,
        seoTitle: input.seoTitle,
        seoDescription: input.seoDescription,
        seoCanonicalUrl: input.seoCanonicalUrl,
        seoOgTitle: input.seoOgTitle,
        seoOgDescription: input.seoOgDescription,
        seoOgImage: seoOgImageResolved,
        seoRobots: input.noindex ? "noindex, nofollow" : input.seoRobots,
        noindex: input.noindex,
        authorUserId: input.authorUserId,
        authorLabel: input.authorLabel,
        cityContext,
        ...(resolvedGeo.geoScope !== undefined
          ? {
              geoScope: resolvedGeo.geoScope,
              cityId: resolvedGeo.cityId,
              regionId: resolvedGeo.regionId,
            }
          : {}),
        categoryId: input.categoryId,
        ...seasonalFields,
        publicationType,
        expiresAt,
        ...(input.featured !== undefined ? { featured: input.featured } : {}),
        ...(input.pinned !== undefined ? { pinned: input.pinned } : {}),
        tags: { set: (input.tagIds ?? []).map((tagId) => ({ id: tagId })) },
      },
      select: { id: true },
    });
    if (input.linkedItems !== undefined) {
      await tx.articleLinkedItem.deleteMany({ where: { articleId: id } });
      if (input.linkedItems.length > 0) {
        await tx.articleLinkedItem.createMany({
          data: input.linkedItems.map((item, position) => ({ articleId: id, ...linkedItemCreateData(item, position) })),
        });
      }
    }
    if (additionalCategoryIds !== undefined) {
      await tx.articleCategoryLink.deleteMany({ where: { articleId: id } });
      if (additionalCategoryIds.length > 0) {
        await tx.articleCategoryLink.createMany({
          data: additionalCategoryIds.map((categoryId, position) => ({ articleId: id, categoryId, position })),
        });
      }
    }
    if (additionalGeographyTargets !== undefined) {
      await tx.articleGeographyTarget.deleteMany({ where: { articleId: id } });
      if (additionalGeographyTargets.length > 0) {
        await tx.articleGeographyTarget.createMany({
          data: additionalGeographyTargets.map((target, position) => ({ articleId: id, ...target, position })),
        });
      }
    }
    await resolveArticleSlugOnSaveInTransaction(tx, id, input.title, input.slug);
    await syncArticleCanonicalInTransaction(tx, id);
  });
  perf.mark("db");

  await runArticleDerivedSideEffects(id, {
    allowPublishedMediaRename: previous.status !== "PUBLISHED",
  });
  perf.mark("seo");

  const next = await getArticleForEditor(id);
  if (!next) throw new Error("Article missing after save");
  perf.mark("response");
  perf.log({ articleId: id, status: input.status });
  return next;
}

export async function submitArticleForModeration(id: string): Promise<ArticleEditorSnapshot> {
  await runArticleCriticalWrite(prisma, async (tx) => {
    const row = await tx.article.findUnique({
      where: { id },
      select: {
        title: true, slug: true, categoryId: true, publicationType: true, geoScope: true, cityId: true, regionId: true,
        _count: { select: { linkedItems: true } },
      },
    });
    if (!row) throw new Error("Article not found");
    assertRequiredJournalCategory(row.categoryId, row.publicationType);
    assertGeoScopeValidForPublish(row.geoScope, row.cityId, row.regionId);
    assertCollectionItemCount(row.publicationType, row._count.linkedItems);
    if (!row.slug?.trim()) {
      await resolveArticleSlugOnSaveInTransaction(tx, id, row.title, null);
    }
    await syncArticleCanonicalInTransaction(tx, id);
    await tx.article.update({
      where: { id },
      data: { status: "PENDING" },
      select: { id: true },
    });
  });
  await runBestEffortArticleEffect("search-index", id, async () => {
    await searchIndexer.upsertArticle(id);
  });
  const next = await getArticleForEditor(id);
  if (!next) throw new Error("Article missing after submit");
  return next;
}

export async function moderateArticle(
  id: string,
  decision: "publish" | "reject",
): Promise<ArticleEditorSnapshot> {
  if (decision === "reject") {
    await prisma.article.update({
      where: { id },
      data: { status: "REJECTED" },
      select: { id: true },
    });
    const rejected = await getArticleForEditor(id);
    if (!rejected) throw new Error("Article missing after reject");
    return rejected;
  }
  await runArticleCriticalWrite(prisma, async (tx) => {
    const row = await tx.article.findUnique({
      where: { id },
      select: {
        title: true, slug: true, geoScope: true, cityId: true, regionId: true,
        categoryId: true, publicationType: true, expiresAt: true, status: true, publishedAt: true,
        _count: { select: { linkedItems: true } },
      },
    });
    if (!row) throw new Error("Article not found");
    assertRequiredJournalCategory(row.categoryId, row.publicationType);
    assertGeoScopeValidForPublish(row.geoScope, row.cityId, row.regionId);
    if (row.publicationType === "COLLECTION") {
      assertCollectionItemCount("COLLECTION", row._count.linkedItems);
    }
    if (!row.slug?.trim()) {
      await resolveArticleSlugOnSaveInTransaction(tx, id, row.title, null);
    }
    await syncArticleCanonicalInTransaction(tx, id);
    await tx.article.update({
      where: { id },
      data: {
        status: "PUBLISHED",
        ...resolvePublishTimestamps(row, new Date()),
      },
      select: { id: true },
    });
  });
  await runBestEffortArticleEffect("search-index", id, async () => {
    await searchIndexer.upsertArticle(id);
  });
  const published = await getArticleForEditor(id);
  if (!published) throw new Error("Article missing after publish");
  return published;
}

/** Быстрые отметки журнала из списка публикаций (без полной формы). */
export async function setArticleJournalFlags(
  id: string,
  flags: { featured?: boolean; pinned?: boolean },
): Promise<{ id: string; featured: boolean; pinned: boolean }> {
  return prisma.article.update({
    where: { id },
    data: {
      ...(flags.featured !== undefined ? { featured: flags.featured } : {}),
      ...(flags.pinned !== undefined ? { pinned: flags.pinned } : {}),
    },
    select: { id: true, featured: true, pinned: true },
  });
}
