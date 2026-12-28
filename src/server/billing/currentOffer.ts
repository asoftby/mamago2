import "server-only";

import { PageType } from "@prisma/client";
import prisma from "@/lib/prisma";
import { getPublicPageIndexWhere } from "@/server/public/publicContentVisibility";

/**
 * The offer an invoice is issued under: the newest public legal page «oferta…».
 * A published edition is never edited: a new one gets its own page, the old one
 * becomes «по прямой ссылке», so every invoice keeps pointing at its own text.
 */
export async function getCurrentOffer() {
  const page = await prisma.page.findFirst({
    where: { ...getPublicPageIndexWhere(), type: PageType.LEGAL, slug: { startsWith: "oferta" } },
    orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }],
    select: { slug: true, publishedAt: true, createdAt: true },
  });
  return page && { offer: page.slug, offerDate: (page.publishedAt ?? page.createdAt).toLocaleDateString("ru-RU", { timeZone: "Europe/Minsk" }) };
}
