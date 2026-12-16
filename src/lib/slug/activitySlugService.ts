/**
 * Activity/Event slug service
 *
 * Principles:
 * - Slug is auto-assigned ONCE when title becomes meaningful (first fill)
 * - Slug NEVER changes automatically afterwards
 * - Slug can be changed only manually via SEO editor (uses updateActivitySlug)
 * - Old slugs are stored in history and must 301 to current slug
 */

import type { Prisma } from "@prisma/client";
import { lockSlugOwner } from "@/lib/slug/lockSlugOwner";
import { prisma, prismaBase, searchIndexer } from "@/lib/prisma";
import { isEventLandingSlug } from "@/lib/discovery/eventLandings";
import { slugifyRu } from "@/lib/slugify";
import { ensureUniqueSlug } from "@/lib/slug/ensureUniqueSlug";
import { createActivitySlugHistoryIgnoreDuplicate } from "@/lib/slug/slugHistoryDedupe";
import { syncActivityCanonical } from "@/lib/seo/syncEntityCanonical";

async function isSlugAvailable(
  slug: string,
  cityId: string | null | undefined,
  excludeActivityId?: string,
  db: Pick<typeof prisma, "activity" | "activitySlugHistory" | "deletedEventUrl" | "eventSeoArchive"> = prisma,
) {
  if (isEventLandingSlug(slug)) return false;
  const existing = await db.activity.findFirst({
    where: { slug, ...(cityId ? { cityId } : {}) },
    select: { id: true },
  });
  if (existing && existing.id !== excludeActivityId) return false;

  const history = await db.activitySlugHistory.findFirst({
    where: { slug, ...(cityId ? { cityId } : {}) },
    select: { activityId: true },
  });
  if (history && history.activityId !== excludeActivityId) return false;

  const reserved = await db.deletedEventUrl.findFirst({
    where: { slug, ...(cityId ? { OR: [{ cityId }, { cityId: null }] } : {}) },
    select: { path: true },
  });
  if (reserved) return false;
  const snapshot = await db.eventSeoArchive.findFirst({ where: { slug, ...(cityId ? { OR: [{ cityId }, { cityId: null }] } : {}) }, select: { activityId: true } });
  return !snapshot || snapshot.activityId === excludeActivityId;
}

export async function generateActivitySlugFromTitle(
  title: string,
  cityId: string | null | undefined,
  excludeActivityId?: string,
) {
  const base = slugifyRu((title || "event").trim(), "event");
  return ensureUniqueSlug({
    base,
    isAvailable: (slug) => isSlugAvailable(slug, cityId, excludeActivityId),
  });
}

/**
 * Assign slug when title is first filled (idempotent).
 * If slug already exists — does nothing.
 */
export async function assignActivitySlugIfMissing(activityId: string, title: string) {
  const activity = await prisma.activity.findUnique({
    where: { id: activityId },
    select: { id: true, slug: true, cityId: true },
  });
  if (!activity) throw new Error(`Activity not found: ${activityId}`);
  if (activity.slug) return activity.slug;

  const slug = await generateActivitySlugFromTitle(title, activity.cityId, activityId);
  await prisma.$transaction(async (tx) => {
    await createActivitySlugHistoryIgnoreDuplicate(tx, activityId, activityId, activity.cityId);
    await tx.activity.update({
      where: { id: activityId },
      data: {
        slug,
        slugUpdatedAt: new Date(),
      },
      select: { id: true },
    });
  });
  await syncActivityCanonical(activityId);
  return slug;
}

/**
 * Update slug manually and store previous slug in history.
 */
export async function updateActivitySlugInTransaction(
  tx: Prisma.TransactionClient,
  activityId: string,
  newSlugRaw: string,
): Promise<string> {
  const newSlug = slugifyRu(newSlugRaw);
  await lockSlugOwner(tx, "Activity", activityId);
  const activity = await tx.activity.findUnique({
    where: { id: activityId },
    select: { slug: true, cityId: true },
  });
  if (!activity) throw new Error(`Activity not found: ${activityId}`);

  if (activity.slug === newSlug) return newSlug;

  if (!activity.slug) {
    await createActivitySlugHistoryIgnoreDuplicate(tx, activityId, activityId, activity.cityId);
  }

  const finalSlug = await ensureUniqueSlug({
    base: newSlug,
    isAvailable: (slug) => isSlugAvailable(slug, activity.cityId, activityId, tx),
  });

  if (activity.slug) {
    await createActivitySlugHistoryIgnoreDuplicate(tx, activityId, activity.slug, activity.cityId);
  }

  await tx.activity.update({
    where: { id: activityId },
    data: { slug: finalSlug, slugUpdatedAt: new Date() },
  });
  return finalSlug;
}

export async function updateActivitySlug(activityId: string, newSlugRaw: string) {
  const finalSlug = await prismaBase.$transaction(async (tx) => {
    const slug = await updateActivitySlugInTransaction(tx, activityId, newSlugRaw);
    await syncActivityCanonical(activityId, tx);
    return slug;
  });
  // Refresh only after commit; a projection failure must not invalidate the saved address.
  try {
    await searchIndexer.upsertActivity(activityId);
  } catch (error) {
    console.error("[activity-slug:search-index]", activityId, error);
  }
  return finalSlug;
}

/**
 * Find activity by current slug or old slug history.
 */
export async function findActivityBySlug(slug: string): Promise<{
  activityId: string;
  isRedirect: boolean;
} | null> {
  const current = await prisma.activity.findFirst({
    where: { slug },
    select: { id: true },
  });
  if (current) return { activityId: current.id, isRedirect: false };

  const hist = await prisma.activitySlugHistory.findFirst({
    where: { slug },
    select: { activityId: true },
  });
  if (hist) return { activityId: hist.activityId, isRedirect: true };

  return null;
}
