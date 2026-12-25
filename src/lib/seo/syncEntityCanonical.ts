import { offerPublicCitySlug } from "@/lib/offers/offerPublicCity";
import { SeoCanonicalSource, type Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { resolveCanonicalEventPublicPathById } from "@/lib/business/resolveCanonicalEventPublicPath";
import {
  buildCityPublicPath,
  buildNationalArticlePath,
} from "@/lib/routing/cityPaths";
import { getOfferPublicPath } from "@/lib/offers/offerPublicUrl";

function absoluteBase(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || "https://mamago.by").replace(/\/$/, "");
}

/**
 * Синхронизирует seoCanonicalUrl с публичным URL (slug или id), если не MANUAL.
 */
export async function syncActivityCanonical(
  activityId: string,
  db: Prisma.TransactionClient = prisma,
): Promise<void> {
  const row = await db.activity.findUnique({
    where: { id: activityId },
    select: {
      id: true,
      seoCanonicalSource: true,
      slug: true,
    },
  });
  if (!row || row.seoCanonicalSource === SeoCanonicalSource.MANUAL) return;

  const path =
    (await resolveCanonicalEventPublicPathById(row.id, db)) ??
    `/minsk/events/${row.slug?.trim() || row.id}`;
  const absolute = `${absoluteBase()}${path}`;
  const hasSlug = !!row.slug?.trim();

  await db.activity.update({
    where: { id: activityId },
    data: {
      seoCanonicalUrl: absolute,
      seoCanonicalSource: hasSlug ? SeoCanonicalSource.AUTO : SeoCanonicalSource.FALLBACK,
    },
    select: { id: true },
  });
}

export async function syncPlaceCanonical(
  placeId: string,
  db: Prisma.TransactionClient = prisma,
): Promise<void> {
  const row = await db.place.findUnique({
    where: { id: placeId },
    select: { id: true, slug: true, seoCanonicalSource: true, city: { select: { slug: true } } },
  });
  if (!row || row.seoCanonicalSource === SeoCanonicalSource.MANUAL) return;
  // A cityless Place can't get a valid city-scoped canonical — see
  // docs/migration/seo/final-url-architecture-2026-08-15.md §2. Leaves the
  // existing seoCanonicalUrl untouched rather than writing a wrong one.
  if (!row.city?.slug) return;

  const seg = row.slug?.trim() || row.id;
  const path = buildCityPublicPath({ citySlug: row.city.slug, type: "place", slug: seg });
  const absolute = `${absoluteBase()}${path}`;
  const hasSlug = !!row.slug?.trim();

  await db.place.update({
    where: { id: placeId },
    data: {
      seoCanonicalUrl: absolute,
      seoCanonicalSource: hasSlug ? SeoCanonicalSource.AUTO : SeoCanonicalSource.FALLBACK,
    },
    select: { id: true },
  });
}

export async function syncOfferCanonical(
  offerId: string,
  db: Prisma.TransactionClient = prisma,
): Promise<void> {
  const row = await db.offer.findUnique({
    where: { id: offerId },
    select: {
      id: true,
      slug: true,
      seoCanonicalSource: true,
      productType: true,
      classFormat: true,
      place: { select: { city: { select: { slug: true } } } },
    },
  });
  if (!row || row.seoCanonicalSource === SeoCanonicalSource.MANUAL) return;
  // A placeless/cityless Offer can't get a valid city-scoped canonical —
  // see docs/migration/seo/final-url-architecture-2026-08-15.md §2-3.
  // Leaves the existing seoCanonicalUrl untouched rather than guessing.
  // Online-only classes are the exception: their canonical city is the default one.
  const citySlug = offerPublicCitySlug(row);
  if (!citySlug) return;

  const path = getOfferPublicPath({ slug: row.slug }, citySlug);
  const absolute = `${absoluteBase()}${path}`;
  const hasSlug = !!row.slug?.trim();

  await db.offer.update({
    where: { id: offerId },
    data: {
      seoCanonicalUrl: absolute,
      seoCanonicalSource: hasSlug ? SeoCanonicalSource.AUTO : SeoCanonicalSource.FALLBACK,
    },
    select: { id: true },
  });
}

export async function syncRouteCanonical(
  routeId: string,
  db: Prisma.TransactionClient = prisma,
): Promise<void> {
  const row = await db.route.findUnique({
    where: { id: routeId },
    select: { id: true, slug: true, seoCanonicalSource: true },
  });
  if (!row || row.seoCanonicalSource === SeoCanonicalSource.MANUAL) return;

  const path = `/routes/${row.slug}`;
  const absolute = `${absoluteBase()}${path}`;

  await db.route.update({
    where: { id: routeId },
    data: {
      seoCanonicalUrl: absolute,
      seoCanonicalSource: SeoCanonicalSource.AUTO,
    },
    select: { id: true },
  });
}

export async function syncArticleCanonicalInTransaction(
  tx: Prisma.TransactionClient,
  articleId: string,
): Promise<void> {
  const row = await tx.article.findUnique({
      where: { id: articleId },
      select: {
        id: true,
        slug: true,
        seoCanonicalSource: true,
        geoScope: true,
        city: { select: { slug: true } },
      },
    });
    if (!row || row.seoCanonicalSource === SeoCanonicalSource.MANUAL) return;

    const seg = row.slug?.trim() || row.id;
    const path =
      row.geoScope === "CITY" && row.city?.slug
        ? buildCityPublicPath({ citySlug: row.city.slug, type: "article", slug: seg })
        : buildNationalArticlePath(seg);
    const absolute = `${absoluteBase()}${path}`;
    const hasSlug = !!row.slug?.trim();

  await tx.article.update({
      where: { id: articleId },
      data: {
        seoCanonicalUrl: absolute,
        seoCanonicalSource: hasSlug ? SeoCanonicalSource.AUTO : SeoCanonicalSource.FALLBACK,
      },
      select: { id: true },
    });
}

export async function syncArticleCanonical(articleId: string): Promise<void> {
  try {
    await prisma.$transaction((tx) => syncArticleCanonicalInTransaction(tx, articleId));
  } catch (e) {
    console.error("[syncArticleCanonical]", articleId, e);
  }
}
