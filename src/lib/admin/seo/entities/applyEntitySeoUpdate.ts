import { Prisma, SeoCanonicalSource } from "@prisma/client";
import prisma, { searchIndexer } from "@/lib/prisma";
import { syncArticleCanonicalInTransaction } from "@/lib/seo/syncEntityCanonical";
import { updateActivitySlug } from "@/lib/slug/activitySlugService";
import { updateArticleSlugInTransaction } from "@/lib/slug/articleSlugService";
import {
  runArticleCriticalWrite,
  runBestEffortArticleEffect,
} from "@/lib/article/articleWriteAtomicity";
import { updateOfferSlug } from "@/lib/slug/offerSlugService";
import { updatePlaceSlug } from "@/lib/slug/placeSlugService";
import { updateRouteSlug } from "@/lib/slug/routeSlugService";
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

export async function applyActivitySeoUpdate(entityId: string, input: SeoEntityUpdateInput): Promise<void> {
  if (typeof input.slug === "string") {
    await updateActivitySlug(entityId, input.slug);
  }
  const data = seoUpdateData(input);
  if (Object.keys(data).length > 0) {
    await prisma.activity.update({ where: { id: entityId }, data, select: { id: true } });
  }
}

export async function applyPlaceSeoUpdate(entityId: string, input: SeoEntityUpdateInput): Promise<void> {
  if (typeof input.slug === "string") {
    await updatePlaceSlug(entityId, input.slug);
  }
  const data = seoUpdateData(input);
  if (Object.keys(data).length > 0) {
    await prisma.place.update({ where: { id: entityId }, data, select: { id: true } });
  }
}

export async function applyOfferSeoUpdate(entityId: string, input: SeoEntityUpdateInput): Promise<void> {
  if (typeof input.slug === "string") {
    await updateOfferSlug(entityId, input.slug);
  }
  const data = seoUpdateData(input);
  if (Object.keys(data).length > 0) {
    await prisma.offer.update({ where: { id: entityId }, data, select: { id: true } });
  }
}

export async function applyRouteSeoUpdate(entityId: string, input: SeoEntityUpdateInput): Promise<void> {
  if (typeof input.slug === "string") {
    await updateRouteSlug(entityId, input.slug);
  }
  const data = seoUpdateData(input);
  if (Object.keys(data).length > 0) {
    await prisma.route.update({ where: { id: entityId }, data, select: { id: true } });
  }
}

export async function applyArticleSeoUpdate(entityId: string, input: SeoEntityUpdateInput): Promise<void> {
  const data = seoUpdateData(input);
  const slug = typeof input.slug === "string" ? input.slug : null;
  if (!slug && Object.keys(data).length === 0) return;

  await runArticleCriticalWrite(prisma, async (tx) => {
    if (slug) await updateArticleSlugInTransaction(tx, entityId, slug);
    if (Object.keys(data).length > 0) {
      await tx.article.update({ where: { id: entityId }, data, select: { id: true } });
    }
    if (slug && input.seoCanonicalUrl === undefined) {
      await syncArticleCanonicalInTransaction(tx, entityId);
    }
  });
  await runBestEffortArticleEffect("search-index", entityId, async () => {
    await searchIndexer.upsertArticle(entityId);
  });
}
