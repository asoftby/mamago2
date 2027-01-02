import type { Page } from "@prisma/client";

/** Legal pages with this slug prefix are editions of the public offer. */
export const OFFER_SLUG = "oferta";

export class OfferEditionLockedError extends Error {
  constructor() {
    super("Опубликованную редакцию оферты нельзя менять: на неё ссылаются счета. Создайте новую страницу, а эту оставьте «По прямой ссылке».");
    this.name = "OfferEditionLockedError";
  }
}

type Edition = Pick<Page, "type" | "slug" | "title" | "content" | "status" | "visibility" | "publishedAt">;

/**
 * Invoices point at the edition by its slug, so once published it keeps its text and address
 * and stays readable. Only its place in the lists may change: public or by direct link.
 */
export function assertOfferEditionKept(page: Edition, change: Partial<Omit<Edition, "publishedAt">>) {
  if (page.type !== "LEGAL" || !page.slug.startsWith(OFFER_SLUG) || !page.publishedAt) return;
  const changed = (["type", "slug", "title"] as const).some(key => change[key] && change[key] !== page[key]) ||
    (change.content !== undefined && (change.content ?? "") !== (page.content ?? "")) ||
    (change.status && change.status !== page.status && change.status !== "PUBLISHED") ||
    (change.visibility === "PRIVATE" && page.visibility !== "PRIVATE");
  if (changed) throw new OfferEditionLockedError();
}
