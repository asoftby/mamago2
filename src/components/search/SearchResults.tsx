"use client";

import Link from "next/link";
import { ArrowRight, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { groupSearchResults, type SearchQuickLink } from "@/lib/search/groupSearchResults";
import { useLastPublicSearchQuery } from "@/hooks/useLastPublicSearchQuery";
import { useLastPublicSearchResult } from "@/hooks/useLastPublicSearchResult";
import { LastSearchEntry } from "./LastSearchEntry";
import type { SearchResultItem as SearchResultItemType } from "@/lib/search/types";
import { resolveVisiblePopularTags } from "@/lib/search/popularSearchTags";
import { SearchResultItem } from "./SearchResultItem";

function SkeletonRows() {
  return (
    <div className="space-y-2 px-1 py-2">
      {Array.from({ length: 6 }, (_, i) => (
        <div
          key={i}
          className="flex gap-3 rounded-xl px-3 py-2.5"
        >
          <div className="h-12 w-12 shrink-0 animate-pulse rounded-lg bg-neutral-200" />
          <div className="flex-1 space-y-2 pt-0.5">
            <div className="h-4 max-w-[75%] animate-pulse rounded bg-neutral-200" />
            <div className="h-3 w-1/4 animate-pulse rounded bg-neutral-200" />
            <div className="h-3 w-1/2 animate-pulse rounded bg-neutral-200" />
          </div>
        </div>
      ))}
    </div>
  );
}

function PopularTagsBlock({
  tags,
  onPopularPick,
}: {
  tags: string[];
  onPopularPick: (term: string) => void;
}) {
  if (tags.length === 0) return null;

  return (
    <div>
      <PanelHeading>Популярное</PanelHeading>
      <ul>
        {tags.map((term) => (
          <li key={term}>
            <button
              type="button"
              onClick={() => onPopularPick(term)}
              className="flex min-h-11 w-full items-center gap-3 text-left text-[17px] text-neutral-900 transition-colors hover:text-primary sm:min-h-9 sm:text-[15px] sm:font-medium"
            >
              <Search className="h-4 w-4 shrink-0 text-[#8a8279]" strokeWidth={2} aria-hidden />
              {term}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function PanelHeading({ children }: { children: React.ReactNode }) {
  return <p className="mb-1.5 text-[13px] font-semibold text-[#6b635a] sm:text-[12.5px]">{children}</p>;
}

/** Apple-style «Быстрые ссылки»: plain rows with a thin arrow, no chrome. */
function QuickLinksBlock({ links, onNavigate }: { links: SearchQuickLink[]; onNavigate?: () => void }) {
  if (links.length === 0) return null;
  return (
    <nav aria-label="Быстрые ссылки">
      <PanelHeading>Быстрые ссылки</PanelHeading>
      <ul>
        {links.map((link) => (
          <li key={link.href}>
            <Link
              href={link.href}
              onClick={onNavigate}
              className="flex min-h-11 items-center gap-3 rounded-lg text-[17px] text-neutral-900 transition-colors hover:text-primary sm:min-h-9 sm:text-[15px] sm:font-medium"
            >
              <ArrowRight className="h-4 w-4 shrink-0 text-[#8a8279]" strokeWidth={2} aria-hidden />
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function SearchResults({
  trimmedQuery,
  loading,
  results,
  activeIndex,
  onPopularPick,
  onSelectResult,
  onLastResultNavigate,
  variant = "overlay",
  quickLinks = [],
  onQuickLinkNavigate,
}: {
  query: string;
  trimmedQuery: string;
  loading: boolean;
  results: SearchResultItemType[];
  /** Index into {@link orderSearchResultsForDisplay}(results) — the order rows are rendered in. */
  activeIndex: number;
  onPopularPick: (term: string) => void;
  onSelectResult: (item: SearchResultItemType) => void;
  onLastResultNavigate: (url: string) => void;
  /** overlay — панель поиска (ограниченная высота на ≥ sm); sheet — fullscreen mobile */
  variant?: "overlay" | "sheet";
  /** «Быстрые ссылки» while the field is empty. */
  quickLinks?: SearchQuickLink[];
  onQuickLinkNavigate?: () => void;
}) {
  const lastSearch = useLastPublicSearchQuery();
  const lastResult = useLastPublicSearchResult();
  // Counts are not wired from SearchQueryLog yet → empty until threshold can be met.
  const popularTags = resolveVisiblePopularTags();
  const showEmptyHints = trimmedQuery.length < 2;
  const showNoResults = trimmedQuery.length >= 2 && !loading && results.length === 0;
  const hasRecent = Boolean(lastResult || lastSearch);
  const showEmptyPanel = showEmptyHints && (hasRecent || popularTags.length > 0 || quickLinks.length > 0);
  const groups = groupSearchResults(results);
  const displayOrder = groups.flatMap((group) => group.items);

  return (
    <div
      className={cn(
        "overflow-y-auto overscroll-contain",
        variant === "sheet"
          ? "mt-0 min-h-0 flex-1"
          : "mt-2 max-sm:min-h-0 max-sm:flex-1 sm:mt-4 sm:max-h-[min(60vh,520px)]",
      )}
    >
      {showEmptyPanel ? (
        <div className="grid gap-7 py-3 sm:grid-cols-2 sm:gap-10">
          <QuickLinksBlock links={quickLinks} onNavigate={onQuickLinkNavigate} />
          {hasRecent || popularTags.length > 0 ? (
            <div className="space-y-6">
              {hasRecent ? (
                <LastSearchEntry
                  result={lastResult}
                  fallbackQuery={lastSearch}
                  onNavigate={onLastResultNavigate}
                  onQueryPick={onPopularPick}
                />
              ) : null}
              <PopularTagsBlock tags={popularTags} onPopularPick={onPopularPick} />
            </div>
          ) : null}
        </div>
      ) : null}

      {trimmedQuery.length >= 2 && loading ? <SkeletonRows /> : null}

      {trimmedQuery.length >= 2 && !loading && results.length > 0 ? (
        <div className="space-y-4 py-2">
          {groups.map((group) => (
            <section key={group.type} aria-label={group.label}>
              <PanelHeading>{group.label}</PanelHeading>
              <ul>
                {group.items.map((item) => (
                  <li key={`${item.type}-${item.id}`}>
                    <SearchResultItem
                      item={item}
                      query={trimmedQuery}
                      active={displayOrder.indexOf(item) === activeIndex}
                      onNavigate={() => onSelectResult(item)}
                    />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : null}

      {showNoResults ? (
        <div className="py-6">
          <p className="text-[15px] font-medium text-neutral-900">Ничего не найдено</p>
          <p className="mt-1 text-sm text-neutral-500">Попробуйте другое слово или откройте быстрые ссылки</p>
          {hasRecent ? (
            <div className="mt-6 text-left">
              <LastSearchEntry
                result={lastResult}
                fallbackQuery={lastSearch}
                onNavigate={onLastResultNavigate}
                onQueryPick={onPopularPick}
              />
            </div>
          ) : null}
          <PopularTagsBlock tags={popularTags} onPopularPick={onPopularPick} />
          {quickLinks.length > 0 ? (
            <div className="mt-6">
              <QuickLinksBlock links={quickLinks} onNavigate={onQuickLinkNavigate} />
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** @deprecated Use resolveVisiblePopularTags() — hardcoded list is no longer rendered as-is. */
export { POPULAR_SEARCH_TAG_CANDIDATES as POPULAR } from "@/lib/search/popularSearchTags";
