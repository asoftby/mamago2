import { cache } from "react";
import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { publicActivityPath, resolveCanonicalCitySlugForEvent } from "@/lib/business/eventPublicLink";
import { resolveActivityCoverUrl } from "@/lib/event/resolveActivityCoverUrl";
import { activityOwnerBusinessActiveWhere } from "@/server/business/businessOperationalPrisma";

const eventAddressSelect = {
  id: true, slug: true, cityId: true,
  place: { select: { cityId: true, city: { select: { slug: true } } } },
  venue: { select: { cityId: true, place: { select: { cityId: true, city: { select: { slug: true } } } } } },
} satisfies Prisma.ActivitySelect;

async function canonicalLocation(tx: Prisma.TransactionClient, row: Prisma.ActivityGetPayload<{ select: typeof eventAddressSelect }>) {
  const ids = [...new Set([row.cityId, row.venue?.cityId].filter((id): id is string => !!id))];
  const cities = await tx.city.findMany({ where: { id: { in: ids } }, select: { id: true, slug: true } });
  const city = (id?: string | null) => cities.find(c=>c.id===id)?.slug ?? null;
  const activityCitySlug = city(row.cityId);
  const placeCitySlug = row.place?.city?.slug ?? null;
  const venueCitySlug = row.venue?.place?.city?.slug ?? city(row.venue?.cityId);
  const citySlug = resolveCanonicalCitySlugForEvent({ activityCitySlug, placeCitySlug, venueCitySlug });
  const cityId = (activityCitySlug === citySlug ? row.cityId : null) ??
    (placeCitySlug === citySlug ? row.place?.cityId : null) ??
    (venueCitySlug === citySlug ? row.venue?.place?.cityId ?? row.venue?.cityId : null) ?? null;
  return { citySlug, cityId };
}

export async function capturePublishedEventSeoArchive(tx: Prisma.TransactionClient, activityId: string, options?: { verifiedArchiveBy: string; evidence: string }) {
  const row = await tx.activity.findUnique({
    where: { id: activityId }, select: {
      ...eventAddressSelect, type: true, status: true, title: true, shortDesc: true, description: true,
      seoTitle: true, seoDescription: true, seoRobots: true, coverImageId: true, coverImageUrl: true,
      images: { select: { id: true, url: true, mediaAssetId: true, width: true, height: true }, orderBy: { sortOrder: "asc" } },
      sessions: { where: { withdrawnAt: null }, select: { startsAt: true }, orderBy: { startsAt: "desc" }, take: 1 },
    },
  });
  // Pending updates can contain unreviewed content; never turn that into a permanent public snapshot.
  if (!row || row.type !== "EVENT") return;
  if (row.status !== "PUBLISHED") {
    if (row.status !== "ARCHIVED" || !options?.evidence.trim() ||
        !(await tx.user.findFirst({ where: { id: options.verifiedArchiveBy, role: "ADMIN" }, select: { id: true } }))) {
      return;
    }
  }
  const location = await canonicalLocation(tx,row);
  const data = {
    ...location, slug: row.slug ?? row.id, title: row.title, shortDesc: row.shortDesc, description: row.description,
    coverImageUrl: resolveActivityCoverUrl(row), seoTitle: row.seoTitle, seoDescription: row.seoDescription,
    seoRobots: row.seoRobots, lastSessionAt: row.sessions[0]?.startsAt ?? null, archivedAt: new Date(),
    verifiedArchiveBy: options?.verifiedArchiveBy ?? null, verificationEvidence: options?.evidence ?? null,
  };
  await tx.eventSeoArchive.upsert({ where: { activityId }, create: { activityId, ...data }, update: data });
}

export async function listEventPublicAddresses(tx: Prisma.TransactionClient, activityId: string) {
  const row = await tx.activity.findUnique({ where: { id: activityId }, select: {
    ...eventAddressSelect, slugHistory: { select: { slug: true, cityId: true, city: { select: { slug: true } } } },
    seoArchive: { select: { citySlug: true, cityId: true, slug: true } },
  } });
  if (!row) return [];
  const canonical = await canonicalLocation(tx,row);
  const entries = [
    { ...canonical, slug: row.slug ?? row.id },
    { ...canonical, slug: row.id },
    ...row.slugHistory.map(h => ({ citySlug: h.city?.slug ?? canonical.citySlug, cityId: h.cityId, slug: h.slug })),
    ...(row.seoArchive ? [row.seoArchive] : []),
  ];
  return [...new Map(entries.map(entry => {
    const path = publicActivityPath(row.id,entry.citySlug,entry.slug);
    return [path, { path, activityId, cityId: entry.cityId, slug: entry.slug }] as const;
  })).values()];
}

export async function reserveDeletedEventUrls(tx: Prisma.TransactionClient, activityId: string, replacementActivityId?: string) {
  const entries = await listEventPublicAddresses(tx,activityId);
  const conflicts = await tx.deletedEventUrl.findMany({ where: { path: { in: entries.map(entry=>entry.path) }, activityId: { not: activityId } }, select: { path:true } });
  if (conflicts.length) throw new Error("Публичный адрес уже зарезервирован другим событием");
  for (const entry of entries) {
    const city = entry.cityId;
    const overlap = await tx.activity.findFirst({
      where: { id:{not:activityId}, type:"EVENT", OR:[
        { id:entry.slug },
        { slug:entry.slug, OR:[{cityId:city},{cityId:null},{place:{cityId:city}},{venue:{cityId:city}}] },
        { slugHistory:{some:{slug:entry.slug,cityId:city}} },
      ] }, select:{id:true},
    });
    if (overlap) throw new Error("Публичный адрес пересекается с другой карточкой");
  }
  await tx.deletedEventUrl.createMany({ data: entries.map(entry => ({
    ...entry, replacementActivityId: replacementActivityId ?? null,
  })), skipDuplicates: true });
}

// Public SEO snapshots only. Never reuse this predicate in booking, search or live listings.
export function archivedEventSeoWhere(): Prisma.EventSeoArchiveWhereInput {
  return { activity: { AND: [
    { type: "EVENT", status: { in: ["ARCHIVED", "DRAFT", "PENDING", "NEEDS_REVISION"] } },
    activityOwnerBusinessActiveWhere,
    { OR: [{ businessId: null }, { business: { operationalStatus: "ACTIVE" } }] },
    { OR: [{ placeId: null }, { place: { ownerBusinessId: null } }, { place: { ownerBusiness: { operationalStatus: "ACTIVE" } } }] },
  ] } };
}

export const loadArchivedEventSeoPage = cache(async (citySlug: string, slugOrId: string) => {
  const rows = await prisma.eventSeoArchive.findMany({
    where: { AND: [archivedEventSeoWhere(), { OR: [
      { citySlug, slug: slugOrId },
      { citySlug, activityId: slugOrId },
      { activity: { slugHistory: { some: { slug: slugOrId, city: { slug: citySlug } } } } },
    ] }] },
    take: 2,
  });
  if (rows.length !== 1) return null;
  const row = rows[0];
  const city = await prisma.city.findFirst({ where: { slug: row.citySlug, isActive: true, isLegacyNonCity: false, country: { isoCode: "BY" } }, select: { id: true } });
  return city ? row : null;
});

export const isDeletedEventPublicPath = cache(async (citySlug: string, slugOrId: string) =>
  Boolean(await prisma.deletedEventUrl.findUnique({
    where: { path: `/${citySlug}/events/${slugOrId}` }, select: { path: true },
  })));
