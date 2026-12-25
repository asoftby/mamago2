/**
 * Article slug service — city-scoped.
 *
 * Principles:
 * - Slug is auto-assigned ONCE when title becomes meaningful
 * - Slug never changes automatically afterwards
 * - Manual slug change via SEO editor stores old slug in history
 * - All lookups are city-scoped: (cityId, slug) is the composite key
 *   CITY articles              → cityId IS NOT NULL
 *   REGION/COUNTRY articles    → cityId IS NULL  (share the national blog slug namespace)
 */

import { lockSlugOwner } from "@/lib/slug/lockSlugOwner";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { articleSlugScopeWhere } from "@/lib/slug/articleSlugScope";
import { ensureUniqueSlug } from "@/lib/slug/ensureUniqueSlug";
import { createArticleSlugHistoryIgnoreDuplicate } from "@/lib/slug/slugHistoryDedupe";
import {
  EmptyPublicationSlugError,
  isMeaningfulPublicationTitle,
  normalizeSlugStrict,
  resolveSlugCandidateForSave,
} from "@/lib/slug/publicSlug";
import { syncArticleCanonical } from "@/lib/seo/syncEntityCanonical";
import { getPublicPublishedArticleWhere } from "@/server/public/publicContentVisibility";

export type ArticleSlugTransactionClient = Prisma.TransactionClient;

export { articleSlugScopeWhere, articlesShareSlugScope } from "@/lib/slug/articleSlugScope";

/** Запись в ArticleSlugHistory при смене slug у уже опубликованной статьи. */
export function shouldRecordArticleSlugHistory(
  previousSlug: string | null | undefined,
  nextSlug: string,
): boolean {
  return Boolean(previousSlug && previousSlug !== nextSlug);
}

/**
 * Check whether a slug is free within a given city scope.
 *
 * @param slug          The slug to check.
 * @param cityId        City scope (null = REGION/COUNTRY scope).
 * @param excludeArticleId  Article id to exclude from the conflict check (for updates).
 */
async function isSlugAvailable(
  slug: string,
  cityId: string | null,
  excludeArticleId?: string,
  db: ArticleSlugTransactionClient = prisma,
) {
  const scope = articleSlugScopeWhere(slug, cityId);
  const existing = await db.article.findFirst({
    where: scope,
    select: { id: true },
  });
  if (existing && existing.id !== excludeArticleId) return false;

  const history = await db.articleSlugHistory.findFirst({
    where: scope,
    select: { articleId: true },
  });
  if (history && history.articleId !== excludeArticleId) return false;

  return true;
}

export async function generateArticleSlugFromTitle(
  title: string,
  cityId: string | null,
  excludeArticleId?: string,
  db: ArticleSlugTransactionClient = prisma,
) {
  const base = resolveSlugCandidateForSave({
    title: isMeaningfulPublicationTitle(title) ? title : "",
    slugInput: null,
    entityType: "article",
    entityId: excludeArticleId ?? "draft",
    allowIdFallback: true,
  });
  return ensureUniqueSlug({
    base,
    isAvailable: (s) => isSlugAvailable(s, cityId, excludeArticleId, db),
  });
}

export async function assignArticleSlugIfMissingInTransaction(
  tx: ArticleSlugTransactionClient,
  articleId: string,
  title: string,
) {
  const article = await tx.article.findUnique({
    where: { id: articleId },
    select: { id: true, slug: true, cityId: true },
  });
  if (!article) throw new Error(`Article not found: ${articleId}`);
  if (article.slug) return article.slug;

  const slug = await generateArticleSlugFromTitle(title, article.cityId, articleId, tx);
  await createArticleSlugHistoryIgnoreDuplicate(tx, articleId, articleId, article.cityId);
  await tx.article.update({
    where: { id: articleId },
    data: { slug, slugUpdatedAt: new Date() },
    select: { id: true },
  });
  return slug;
}

export async function assignArticleSlugIfMissing(
  articleId: string,
  title: string,
) {
  const slug = await prisma.$transaction((tx) =>
    assignArticleSlugIfMissingInTransaction(tx, articleId, title),
  );
  await syncArticleCanonical(articleId);
  return slug;
}

export type UpdateArticleSlugOptions = {
  /**
   * If true — slug must be free exactly as-is (after slugify).
   * Otherwise on conflict a suffix (-2, -3, …) is appended.
   */
  strict?: boolean;
};

export async function updateArticleSlugInTransaction(
  tx: ArticleSlugTransactionClient,
  articleId: string,
  newSlugRaw: string,
  options?: UpdateArticleSlugOptions,
) {
  const trimmed = newSlugRaw.trim();
  const newSlug = trimmed
    ? normalizeSlugStrict(trimmed) || (() => { throw new EmptyPublicationSlugError(); })()
    : normalizeSlugStrict(newSlugRaw);
  if (!newSlug) throw new EmptyPublicationSlugError();

  await lockSlugOwner(tx, "Article", articleId);
  const current = await tx.article.findUnique({
    where: { id: articleId },
    select: { slug: true, cityId: true },
  });
  if (!current) throw new Error(`Article not found: ${articleId}`);
  if (current.slug === newSlug) return newSlug;

  if (options?.strict) {
    if (!trimmed) {
      throw new Error("Укажите корректный slug или оставьте поле пустым для автогенерации");
    }
    const ok = await isSlugAvailable(newSlug, current.cityId, articleId, tx);
    if (!ok) {
      throw new Error("Этот адрес (slug) уже занят другой статьёй или зарезервирован в истории URL");
    }
  }

  if (!current.slug) {
    await createArticleSlugHistoryIgnoreDuplicate(tx, articleId, articleId, current.cityId);
  }
  const finalSlug = options?.strict
    ? newSlug
    : await ensureUniqueSlug({
        base: newSlug,
        isAvailable: async (slug) => isSlugAvailable(slug, current.cityId, articleId, tx),
      });
  if (shouldRecordArticleSlugHistory(current.slug, finalSlug)) {
    await createArticleSlugHistoryIgnoreDuplicate(tx, articleId, current.slug!, current.cityId);
  }
  await tx.article.update({
    where: { id: articleId },
    data: { slug: finalSlug, slugUpdatedAt: new Date() },
    select: { id: true },
  });
  return finalSlug;
}

export async function updateArticleSlug(
  articleId: string,
  newSlugRaw: string,
  options?: UpdateArticleSlugOptions,
) {
  const trimmed = newSlugRaw.trim();
  const newSlug = trimmed
    ? normalizeSlugStrict(trimmed) || (() => { throw new EmptyPublicationSlugError(); })()
    : normalizeSlugStrict(newSlugRaw);
  if (!newSlug) {
    throw new EmptyPublicationSlugError();
  }

  // We need the cityId to scope the uniqueness check
  const article = await prisma.article.findUnique({
    where: { id: articleId },
    select: { slug: true, cityId: true },
  });
  if (!article) throw new Error(`Article not found: ${articleId}`);

  const cityId = article.cityId;

  if (options?.strict) {
    if (!trimmed) {
      throw new Error("Укажите корректный slug или оставьте поле пустым для автогенерации");
    }
    const ok = await isSlugAvailable(newSlug, cityId, articleId);
    if (!ok) {
      throw new Error(
        "Этот адрес (slug) уже занят другой статьёй или зарезервирован в истории URL",
      );
    }
  }

  await prisma.$transaction((tx) =>
    updateArticleSlugInTransaction(tx, articleId, newSlugRaw, options),
  );
  await syncArticleCanonical(articleId);
}

/**
 * Canonical public lookup predicates for an article slug.
 *
 * These are deliberately stricter than slug-allocation checks above: drafts,
 * pending/rejected revisions and archived articles may reserve a slug, but
 * must never resolve through a public route or a historical redirect.
 */
export function articlePublicSlugWhere(slug: string, cityId: string | null) {
  return {
    ...getPublicPublishedArticleWhere(),
    slug,
    cityId: cityId ?? null,
  };
}

export function articlePublicSlugHistoryWhere(slug: string, cityId: string | null) {
  return {
    slug,
    cityId: cityId ?? null,
    article: getPublicPublishedArticleWhere(),
  };
}

/**
 * Find a publicly visible article by slug within a city scope.
 *
 * Only PUBLISHED articles may resolve either through their current slug or
 * through ArticleSlugHistory. This keeps public route, metadata and JSON-LD
 * fallbacks from exposing unpublished article content.
 *
 * @param slug    The slug to look up.
 * @param cityId  City scope (null = REGION/COUNTRY scope).
 */
export async function findArticleBySlug(
  slug: string,
  cityId: string | null,
): Promise<{ articleId: string; isRedirect: boolean } | null> {
  const current = await prisma.article.findFirst({
    where: articlePublicSlugWhere(slug, cityId),
    select: { id: true },
  });
  if (current) return { articleId: current.id, isRedirect: false };

  const hist = await prisma.articleSlugHistory.findFirst({
    where: articlePublicSlugHistoryWhere(slug, cityId),
    select: { articleId: true },
  });
  if (hist) return { articleId: hist.articleId, isRedirect: true };

  return null;
}
