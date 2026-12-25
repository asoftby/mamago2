import "server-only";
import { unstable_cache } from "next/cache";
import { PageType } from "@prisma/client";
import prisma from "@/lib/prisma";
import { getPublicPageIndexWhere } from "@/server/public/publicContentVisibility";

export const FOOTER_LEGAL_LINKS_TAG = "footer-legal-links";
const REVALIDATE_SECONDS = 300;
const MAX_LINKS = 8;

export type FooterLegalLink = { href: string; title: string };

const readLegalLinks = unstable_cache(
  async (): Promise<FooterLegalLink[]> => {
    const pages = await prisma.page.findMany({
      where: { ...getPublicPageIndexWhere(), type: PageType.LEGAL },
      select: { slug: true, title: true },
      orderBy: [{ title: "asc" }, { slug: "asc" }],
      take: MAX_LINKS,
    });
    return pages.map(({ slug, title }) => ({ href: `/legal/${encodeURIComponent(slug)}`, title }));
  },
  ["footer-legal-links"],
  { revalidate: REVALIDATE_SECONDS, tags: [FOOTER_LEGAL_LINKS_TAG] },
);

/** Опубликованные юридические документы для подвала. Сбой базы не должен ронять публичную страницу. */
export async function getFooterLegalLinks(): Promise<FooterLegalLink[]> {
  try {
    return await readLegalLinks();
  } catch (error) {
    console.error("[footer] legal links unavailable", error instanceof Error ? error.name : "unknown");
    return [];
  }
}
