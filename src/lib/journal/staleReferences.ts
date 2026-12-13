import prisma from "@/lib/prisma";
import type { ArticleBlockEntityType } from "@/lib/publications/articleMvp";
import {
  getPublicListingActivityWhere,
  getPublicPublishedArticleWhere,
  getReleaseScopedPublicOfferWhere,
  getPublicPublishedPlaceWhere,
} from "@/server/public/publicContentVisibility";

type Kind = Exclude<ArticleBlockEntityType, "ROUTE">;
export type ContentReference =
  | { kind: Kind; by: "id"; value: string }
  | { kind: Kind; by: "slug"; value: string; citySlug: string };

const PATH_KIND: Record<string, Kind> = { events: "EVENT", places: "PLACE", offers: "OFFER", blog: "ARTICLE" };
// Own addresses only: either relative, or on mamago.by. The delimiter before a
// relative path keeps `https://other.by/minsk/events/x` out.
const INTERNAL_LINK =
  /(?:https?:\/\/(?:www\.)?mamago\.by|(?<=["'(\s]))(?:\/([a-z0-9-]+))?\/(events|places|offers|blog)\/([a-z0-9-]+)(?=[/?#"')\s<]|$)/g;

function collectStrings(value: unknown, out: string[]): void {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) for (const item of value) collectStrings(item, out);
  else if (value && typeof value === "object") for (const item of Object.values(value)) collectStrings(item, out);
}

/** Catalogue cards and internal links of one publication. Pure. */
export function extractContentReferences(contentJson: unknown): ContentReference[] {
  const found = new Map<string, ContentReference>();
  const add = (reference: ContentReference) =>
    found.set([reference.kind, reference.by, reference.value, reference.by === "slug" ? reference.citySlug : ""].join(":"), reference);

  const blocks = (contentJson as { blocks?: unknown } | null)?.blocks;
  for (const block of Array.isArray(blocks) ? blocks : []) {
    if (block?.type !== "activityCard" || typeof block.entityId !== "string" || !block.entityId) continue;
    if (["EVENT", "PLACE", "OFFER", "ARTICLE"].includes(block.entityType)) add({ kind: block.entityType, by: "id", value: block.entityId });
  }
  const strings: string[] = [];
  collectStrings(contentJson, strings);
  for (const text of strings) {
    for (const match of text.matchAll(INTERNAL_LINK)) {
      // Only the Journal has a cityless public address (`/blog/{slug}`, country and region articles).
      const citySlug = match[1] ?? "";
      if (!citySlug && match[2] !== "blog") continue;
      add({ kind: PATH_KIND[match[2]], by: "slug", value: match[3], citySlug });
    }
  }
  return [...found.values()];
}

export type ReferencedRow = { id: string; slug: string | null; title: string; cityId: string | null };
export type ReferenceLookup = Record<Kind, { rows: ReferencedRow[]; liveIds: ReadonlySet<string> }> & {
  cityIdBySlug: ReadonlyMap<string, string>;
};

/**
 * Titles of referenced items readers can no longer use: past events and
 * unpublished content. A missing card is reported; an unknown slug is not,
 * because the same address space holds landings, categories and old slugs.
 * Slugs are unique per city only. As in the public routes, content of the
 * linked city wins; another namesake is used only when that city has none.
 */
export function findStaleReferences(references: readonly ContentReference[], lookup: ReferenceLookup): string[] {
  const stale = new Set<string>();
  for (const reference of references) {
    const { rows, liveIds } = lookup[reference.kind];
    const named = rows.filter((row) => (reference.by === "id" ? row.id : row.slug) === reference.value);
    const local = reference.by === "slug"
      ? named.filter((row) => row.cityId === (reference.citySlug ? lookup.cityIdBySlug.get(reference.citySlug) : null))
      : [];
    let matches = local.length > 0 ? local : named;
    // Article addresses: the national article wins, and several live namesakes
    // in other cities open nothing (resolveCityArticlePublicRoute).
    if (local.length === 0 && reference.kind === "ARTICLE" && reference.by === "slug") {
      const national = named.filter((row) => row.cityId === null);
      if (national.length > 0) matches = national;
      else if (named.filter((row) => liveIds.has(row.id)).length > 1) {
        stale.add(named[0].title);
        continue;
      }
    }
    if (matches.some((row) => liveIds.has(row.id))) continue;
    if (matches.length > 0) stale.add(matches[0].title);
    else if (reference.by === "id") stale.add("Удалённая карточка");
  }
  return [...stale];
}

/** One city query plus at most two bounded queries per referenced kind for the whole list, never per article. */
export async function loadReferenceLookup(references: readonly ContentReference[], now: Date): Promise<ReferenceLookup> {
  async function load(
    kind: Kind,
    all: (where: { OR: Array<Record<string, { in: string[] }>> }) => Promise<ReferencedRow[]>,
    live: (ids: string[]) => Promise<Array<{ id: string }>>,
  ) {
    const own = references.filter((reference) => reference.kind === kind);
    if (own.length === 0) return { rows: [], liveIds: new Set<string>() };
    const values = (by: "id" | "slug") => [...new Set(own.filter((r) => r.by === by).map((r) => r.value))];
    const rows = await all({ OR: [{ id: { in: values("id") } }, { slug: { in: values("slug") } }] });
    const liveIds = rows.length ? (await live(rows.map((row) => row.id))).map((row) => row.id) : [];
    return { rows, liveIds: new Set(liveIds) };
  }
  const select = { id: true, slug: true, title: true, cityId: true } as const;
  const citySlugs = [...new Set(references.flatMap((reference) => reference.by === "slug" && reference.citySlug ? [reference.citySlug] : []))];
  const [cities, EVENT, PLACE, OFFER, ARTICLE] = await Promise.all([
    citySlugs.length ? prisma.city.findMany({ where: { slug: { in: citySlugs } }, select: { id: true, slug: true } }) : [],
    load("EVENT", (where) => prisma.activity.findMany({ where, select }),
      (ids) => prisma.activity.findMany({ where: { AND: [{ id: { in: ids } }, getPublicListingActivityWhere(now)] }, select: { id: true } })),
    load("PLACE", (where) => prisma.place.findMany({ where, select }),
      (ids) => prisma.place.findMany({ where: { AND: [{ id: { in: ids } }, getPublicPublishedPlaceWhere(now)] }, select: { id: true } })),
    load("OFFER", (where) => prisma.offer.findMany({ where, select }),
      (ids) => prisma.offer.findMany({ where: { AND: [{ id: { in: ids } }, getReleaseScopedPublicOfferWhere(now)] }, select: { id: true } })),
    load("ARTICLE", (where) => prisma.article.findMany({ where, select }),
      (ids) => prisma.article.findMany({ where: { AND: [{ id: { in: ids } }, getPublicPublishedArticleWhere()] }, select: { id: true } })),
  ]);
  return { EVENT, PLACE, OFFER, ARTICLE, cityIdBySlug: new Map(cities.map((city) => [city.slug, city.id])) };
}
