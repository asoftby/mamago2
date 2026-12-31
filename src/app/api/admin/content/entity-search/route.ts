import { NextRequest, NextResponse } from "next/server";
import { ActivityType } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireAdminOrModerator } from "@/lib/article/requireAdminOrModerator";
import { getPublicActivityDetailWhere, getPublicPublishedArticleWhere, getReleaseScopedPublicOfferWhere, getPublicRouteIndexWhere, getPublicPublishedPlaceWhere } from "@/server/public/publicContentVisibility";
import type { ArticleBlockEntityType } from "@/lib/publications/articleMvp";

const VALID_TYPES: ArticleBlockEntityType[] = ["EVENT", "PLACE", "OFFER", "ROUTE", "ARTICLE"];

export async function GET(req: NextRequest) {
  const user = await requireAdminOrModerator();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const q = req.nextUrl.searchParams.get("q")?.trim() ?? "";
  const type = req.nextUrl.searchParams.get("type") as ArticleBlockEntityType | null;

  if (type && !VALID_TYPES.includes(type)) {
    return NextResponse.json(
      { error: `type must be one of: ${VALID_TYPES.join(", ")}` },
      { status: 400 },
    );
  }

  if (q.length < 2) {
    return NextResponse.json({ results: [] });
  }

  try {
    // Без type — один поиск сразу по всем типам.
    const groups = await Promise.all(
      (type ? [type] : VALID_TYPES).map((kind) => search(kind, q, type ? 10 : 5)),
    );
    return NextResponse.json({ results: groups.flat() });
  } catch (e) {
    console.error("[entity-search]", e);
    return NextResponse.json({ results: [] });
  }
}

/** `hidden` — читатель не увидит карточку: черновик, снято с публикации или прошло. */
async function search(type: ArticleBlockEntityType, q: string, take: number) {
  const title = { contains: q, mode: "insensitive" as const };
  const orderBy = { title: "asc" as const };
  const withCity = { id: true, title: true, slug: true, city: { select: { name: true } } } as const;
  const viaPlace = { id: true, title: true, slug: true, place: { select: { city: { select: { name: true } } } } } as const;

  const rows: Array<{ id: string; title: string; slug: string | null; city: string | undefined }> =
    type === "PLACE"
      ? (await prisma.place.findMany({ where: { title }, select: withCity, take, orderBy })).map((r) => ({ ...r, city: r.city?.name }))
      : type === "EVENT"
        ? (await prisma.activity.findMany({ where: { type: ActivityType.EVENT, title }, select: viaPlace, take, orderBy })).map((r) => ({ ...r, city: r.place?.city?.name }))
        : type === "OFFER"
          ? (await prisma.offer.findMany({ where: { title }, select: viaPlace, take, orderBy })).map((r) => ({ ...r, city: r.place?.city?.name }))
          : type === "ROUTE"
            ? (await prisma.route.findMany({ where: { title }, select: withCity, take, orderBy })).map((r) => ({ ...r, city: r.city?.name }))
            : (await prisma.article.findMany({ where: { title }, select: withCity, take, orderBy })).map((r) => ({ ...r, city: r.city?.name }));
  if (!rows.length) return [];

  const id = { in: rows.map((r) => r.id) };
  const select = { id: true } as const;
  const visible =
    type === "PLACE"
      ? await prisma.place.findMany({ where: { AND: [{ id }, getPublicPublishedPlaceWhere()] }, select })
      : type === "EVENT"
        ? await prisma.activity.findMany({ where: { id, ...getPublicActivityDetailWhere() }, select })
        : type === "OFFER"
          ? await prisma.offer.findMany({ where: { id, ...getReleaseScopedPublicOfferWhere() }, select })
          : type === "ROUTE"
            ? await prisma.route.findMany({ where: { id, ...getPublicRouteIndexWhere() }, select })
            : await prisma.article.findMany({ where: { id, ...getPublicPublishedArticleWhere() }, select });
  const visibleIds = new Set(visible.map((r) => r.id));

  return rows.map((r) => ({
    id: r.id,
    type,
    title: r.title,
    slug: r.slug ?? undefined,
    subtitle: r.city,
    hidden: !visibleIds.has(r.id),
  }));
}
