import "server-only";

import { PageType } from "@prisma/client";
import prisma from "@/lib/prisma";
import { prepareRichContentHtml } from "@/components/content/richContentHtml";
import { INVOICE_SUBJECT } from "@/lib/billing/invoice";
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
    select: { slug: true, title: true, content: true, publishedAt: true, createdAt: true },
  });
  return page && { offer: page.slug, title: page.title, content: page.content ?? "", offerDate: (page.publishedAt ?? page.createdAt).toLocaleDateString("ru-RU", { timeZone: "Europe/Minsk" }) };
}

/**
 * The current offer as the cabinet shows it. A business has accepted an edition
 * once it has an invoice under it: that record keeps who accepted and when.
 */
export async function getCabinetOffer(businessId: string) {
  const current = await getCurrentOffer();
  if (!current) return null;
  const accepted = await prisma.supportThread.findFirst({
    where: {
      businessId, subject: { startsWith: INVOICE_SUBJECT },
      messages: { some: { body: { contains: `\nОферта: ${current.offer}\n` } } },
    },
    select: { id: true },
  });
  const { content, ...offer } = current;
  return { ...offer, html: prepareRichContentHtml(content), accepted: Boolean(accepted) };
}
