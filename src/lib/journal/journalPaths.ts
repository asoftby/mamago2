/** Списки «Журнала» (все материалы и рубрики), не сами статьи. */
export function isJournalListingPath(pathname: string | null): boolean {
  return /^(\/[^/]+)?\/blog(\/category\/[^/]+)?\/?$/.test(pathname ?? "");
}

/** Страница статьи: лента статей бесконечная, действия живут у каждой статьи, а не в шапке. */
export function isArticlePath(pathname: string | null): boolean {
  return /^(\/[^/]+)?\/blog\/(?!category(\/|$))[^/]+\/?$/.test(pathname ?? "");
}
