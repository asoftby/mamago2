/**
 * Route slug service
 *
 * Principles:
 * - Slug is assigned on create (and stays stable)
 * - Slug never changes automatically when title changes
 * - Manual slug change via SEO editor stores old slug in history
 */

import { lockSlugOwner } from "@/lib/slug/lockSlugOwner";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { slugifyRu } from "@/lib/slugify";
import { ensureUniqueSlug } from "@/lib/slug/ensureUniqueSlug";
import { createRouteSlugHistoryIgnoreDuplicate } from "@/lib/slug/slugHistoryDedupe";

async function isSlugAvailable(
  slug: string,
  excludeRouteId?: string,
  db: Pick<Prisma.TransactionClient, "route" | "routeSlugHistory"> = prisma,
) {
  const existing = await db.route.findUnique({
    where: { slug },
    select: { id: true },
  });
  if (existing && existing.id !== excludeRouteId) return false;

  const history = await db.routeSlugHistory.findUnique({
    where: { slug },
    select: { routeId: true },
  });
  if (history && history.routeId !== excludeRouteId) return false;

  return true;
}

export async function generateRouteSlugFromTitle(title: string, excludeRouteId?: string) {
  const base = slugifyRu((title || "route").trim(), "route");
  return ensureUniqueSlug({
    base,
    isAvailable: (s) => isSlugAvailable(s, excludeRouteId),
  });
}

export async function updateRouteSlugInTransaction(
  tx: Prisma.TransactionClient,
  routeId: string,
  newSlugRaw: string,
): Promise<void> {
  const newSlug = slugifyRu(newSlugRaw);
  await lockSlugOwner(tx, "Route", routeId);
  const route = await tx.route.findUnique({
    where: { id: routeId },
    select: { slug: true },
  });
  if (!route) throw new Error(`Route not found: ${routeId}`);
  if (route.slug === newSlug) return;

  const finalSlug = await ensureUniqueSlug({
    base: newSlug,
    isAvailable: (s) => isSlugAvailable(s, routeId, tx),
  });

  await createRouteSlugHistoryIgnoreDuplicate(tx, routeId, route.slug);
  await tx.route.update({
    where: { id: routeId },
    data: { slug: finalSlug, slugUpdatedAt: new Date() },
  });
}

export async function findRouteBySlug(slug: string): Promise<{ routeId: string; isRedirect: boolean } | null> {
  const current = await prisma.route.findUnique({ where: { slug }, select: { id: true } });
  if (current) return { routeId: current.id, isRedirect: false };

  const hist = await prisma.routeSlugHistory.findUnique({ where: { slug }, select: { routeId: true } });
  if (hist) return { routeId: hist.routeId, isRedirect: true };

  return null;
}

