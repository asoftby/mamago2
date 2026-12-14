import { Prisma, SeoCanonicalSource } from "@prisma/client";
import { prismaBase, searchIndexer } from "@/lib/prisma";
import {
  syncActivityCanonical,
  syncArticleCanonicalInTransaction,
  syncOfferCanonical,
  syncPlaceCanonical,
  syncRouteCanonical,
} from "@/lib/seo/syncEntityCanonical";
import { updateActivitySlugInTransaction } from "@/lib/slug/activitySlugService";
import { updateArticleSlugInTransaction } from "@/lib/slug/articleSlugService";
import {
  runArticleCriticalWrite,
  runBestEffortArticleEffect,
} from "@/lib/article/articleWriteAtomicity";
import { updateOfferSlugInTransaction } from "@/lib/slug/offerSlugService";
import { updatePlaceSlugInTransaction } from "@/lib/slug/placeSlugService";
import { updateRouteSlugInTransaction } from "@/lib/slug/routeSlugService";
import type { SeoEntityUpdateInput } from "./types";

function seoUpdateData(input: SeoEntityUpdateInput) {
  const { slug: _slug, seoCanonicalUrl, seoJsonLdOverride, ...fields } = input;
  return {
    ...fields,
    ...(seoCanonicalUrl === undefined ? {} : {
      seoCanonicalUrl,
      seoCanonicalSource: seoCanonicalUrl === null
        ? SeoCanonicalSource.FALLBACK
        : SeoCanonicalSource.MANUAL,
    }),
    ...(seoJsonLdOverride === undefined ? {} : {
      seoJsonLdOverride: seoJsonLdOverride === null ? Prisma.DbNull : seoJsonLdOverride,
    }),
  };
}

/**
 * Slug, redirect history, canonical and metadata are saved together: a failed later
 * write must not leave a new address with the old canonical.
 */
async function applySeoUpdate(
  entityId: string,
  input: SeoEntityUpdateInput,
  target: {
    changeSlug: (tx: Prisma.TransactionClient, id: string, slug: string) => Promise<unknown>;
    syncCanonical: (id: string, tx: Prisma.TransactionClient) => Promise<void>;
    update: (tx: Prisma.TransactionClient, data: ReturnType<typeof seoUpdateData>) => Promise<unknown>;
    reindex: (id: string) => Promise<void>;
    reindexMetadata?: boolean;
  },
): Promise<void> {
  const data = seoUpdateData(input);
  const slug = typeof input.slug === "string" ? input.slug : null;
  if (!slug && Object.keys(data).length === 0) return;

  // SEO writes cannot change coordinates. The base client also avoids dispatching
  // search projections from an uncommitted transaction via the Prisma extension.
  await prismaBase.$transaction(async (tx) => {
    if (slug) {
      await target.changeSlug(tx, entityId, slug);
      await target.syncCanonical(entityId, tx);
    }
    if (Object.keys(data).length > 0) await target.update(tx, data);
  });
  // Search documents are rebuildable projections, not part of the committed save.
  if (slug || target.reindexMetadata) {
    try {
      await target.reindex(entityId);
    } catch (error) {
      console.error("[seo-save:search-index]", entityId, error);
    }
  }
}

export async function applyActivitySeoUpdate(entityId: string, input: SeoEntityUpdateInput): Promise<void> {
  await applySeoUpdate(entityId, input, {
    changeSlug: updateActivitySlugInTransaction,
    syncCanonical: syncActivityCanonical,
    update: (tx, data) => tx.activity.update({ where: { id: entityId }, data, select: { id: true } }),
    reindex: (id) => searchIndexer.upsertActivity(id),
  });
}

export async function applyPlaceSeoUpdate(entityId: string, input: SeoEntityUpdateInput): Promise<void> {
  await applySeoUpdate(entityId, input, {
    changeSlug: updatePlaceSlugInTransaction,
    syncCanonical: syncPlaceCanonical,
    update: (tx, data) => tx.place.update({ where: { id: entityId }, data, select: { id: true } }),
    reindex: (id) => searchIndexer.upsertPlace(id),
  });
}

export async function applyOfferSeoUpdate(entityId: string, input: SeoEntityUpdateInput): Promise<void> {
  await applySeoUpdate(entityId, input, {
    changeSlug: updateOfferSlugInTransaction,
    syncCanonical: syncOfferCanonical,
    update: (tx, data) => tx.offer.update({ where: { id: entityId }, data, select: { id: true } }),
    reindex: (id) => searchIndexer.upsertOffer(id),
  });
}

export async function applyRouteSeoUpdate(entityId: string, input: SeoEntityUpdateInput): Promise<void> {
  await applySeoUpdate(entityId, input, {
    changeSlug: updateRouteSlugInTransaction,
    syncCanonical: syncRouteCanonical,
    update: (tx, data) => tx.route.update({ where: { id: entityId }, data, select: { id: true } }),
    reindex: (id) => searchIndexer.upsertRoute(id),
    // Route search cards include seoDescription; other non-slug SEO fields do not affect them.
    reindexMetadata: input.seoDescription !== undefined,
  });
}

export async function applyArticleSeoUpdate(entityId: string, input: SeoEntityUpdateInput): Promise<void> {
  const data = seoUpdateData(input);
  const slug = typeof input.slug === "string" ? input.slug : null;
  if (!slug && Object.keys(data).length === 0) return;

  await runArticleCriticalWrite(prismaBase, async (tx) => {
    if (slug) await updateArticleSlugInTransaction(tx, entityId, slug);
    if (Object.keys(data).length > 0) {
      await tx.article.update({ where: { id: entityId }, data, select: { id: true } });
    }
    if (slug && input.seoCanonicalUrl === undefined) {
      await syncArticleCanonicalInTransaction(tx, entityId);
    }
  });
  if (slug || input.seoTitle !== undefined || input.seoDescription !== undefined) {
    await runBestEffortArticleEffect("search-index", entityId, async () => {
      await searchIndexer.upsertArticle(entityId);
    });
  }
}
