import type { SearchResultItem, SearchResultType } from "./types";

/** Display order of result groups in the search panel (events first, editorial last). */
export const SEARCH_GROUP_ORDER: readonly SearchResultType[] = ["activity", "offer", "place", "route", "article"];

export const SEARCH_GROUP_LABELS: Record<SearchResultType, string> = {
  activity: "События",
  offer: "Предложения",
  place: "Места",
  route: "Маршруты",
  article: "Статьи",
};

export type SearchResultGroup = { type: SearchResultType; label: string; items: SearchResultItem[] };

/** Stable grouping: keeps the API's relevance order inside each group. */
export function groupSearchResults(results: readonly SearchResultItem[]): SearchResultGroup[] {
  return SEARCH_GROUP_ORDER
    .map((type) => ({ type, label: SEARCH_GROUP_LABELS[type], items: results.filter((item) => item.type === type) }))
    .filter((group) => group.items.length > 0);
}

/** Flat list in the same order the groups are rendered — keyboard navigation walks this. */
export function orderSearchResultsForDisplay(results: readonly SearchResultItem[]): SearchResultItem[] {
  return groupSearchResults(results).flatMap((group) => group.items);
}

export type SearchQuickLink = { label: string; href: string };

/** «Быстрые ссылки» shown while the search field is empty. Only existing public routes. */
export function buildSearchQuickLinks(citySlug: string | null | undefined): SearchQuickLink[] {
  const links: SearchQuickLink[] = [];
  if (citySlug) {
    links.push(
      { label: "Куда пойти сегодня", href: `/${citySlug}/events?preset=today` },
      { label: "Завтра", href: `/${citySlug}/events?preset=tomorrow` },
      { label: "На выходных", href: `/${citySlug}/events?preset=weekend` },
      { label: "Статьи и обзоры", href: `/${citySlug}/blog` },
    );
  }
  links.push({ label: "Мой план", href: "/me/plan" });
  return links;
}
