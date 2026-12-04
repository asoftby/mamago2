"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Portal } from "@/components/ui/portal";
import { cn } from "@/lib/utils";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { PUBLIC_SEARCH_DEBOUNCE_MS } from "@/lib/search/constants";
import { buildPublicSearchApiUrl } from "@/lib/search/buildPublicSearchApiUrl";
import { rememberLastOpenedPublicSearchResult } from "@/lib/search/recentPublicSearch";
import type { SearchResultItem as SearchResultItemType } from "@/lib/search/types";
import { buildSearchQuickLinks, orderSearchResultsForDisplay } from "@/lib/search/groupSearchResults";
import { ArrowRight, X } from "lucide-react";
import { SearchInput } from "./SearchInput";
import { SearchResults } from "./SearchResults";

export function SearchOverlay({
  open,
  onOpenChange,
  citySlug,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Active public city slug — attached to /api/search for SearchQueryLog geo. */
  citySlug?: string | null;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResultItemType[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);

  const debounced = useDebouncedValue(query, PUBLIC_SEARCH_DEBOUNCE_MS);
  const trimmed = debounced.trim();
  const queryTrim = query.trim();
  const debouncing = queryTrim.length >= 2 && queryTrim !== trimmed;

  useEffect(() => {
    if (!open) {
      setQuery("");
      setResults([]);
      setLoading(false);
      setActiveIndex(-1);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (trimmed.length < 2) {
      setResults([]);
      setLoading(false);
      setActiveIndex(-1);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setActiveIndex(-1);

    (async () => {
      try {
        const res = await fetch(
          buildPublicSearchApiUrl({ q: trimmed, citySlug }),
          { credentials: "include", cache: "no-store" },
        );
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { results: SearchResultItemType[] };
        if (!cancelled) setResults(Array.isArray(data.results) ? orderSearchResultsForDisplay(data.results) : []);
      } catch {
        if (!cancelled) setResults([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, trimmed, citySlug]);

  const close = useCallback(() => {
    onOpenChange(false);
  }, [onOpenChange]);

  const navigateTo = useCallback(
    (item: SearchResultItemType) => {
      const q = query.trim();
      if (q.length >= 2) rememberLastOpenedPublicSearchResult(item, q);
      router.push(item.url);
      close();
    },
    [router, close, query],
  );

  const navigateToLastResult = useCallback(
    (url: string) => {
      router.push(url);
      close();
    },
    [router, close],
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
        return;
      }
      if (results.length === 0 || trimmed.length < 2) return;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIndex((i) =>
          i < 0 ? 0 : Math.min(i + 1, results.length - 1),
        );
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex((i) => (i <= 0 ? -1 : i - 1));
      } else if (e.key === "Enter" && activeIndex >= 0 && results[activeIndex]) {
        e.preventDefault();
        navigateTo(results[activeIndex]);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, close, results, trimmed, activeIndex, navigateTo]);

  useEffect(() => {
    if (results.length > 0 && activeIndex >= results.length) {
      setActiveIndex(results.length - 1);
    }
  }, [results, activeIndex]);

  if (!open) return null;

  return (
    <Portal>
      <div
        className="fixed inset-0 z-[200] flex flex-col animate-in fade-in duration-200"
        role="dialog"
        aria-modal="true"
        aria-label="Поиск"
      >
        {/* Desktop: the page stays visible below the panel, softly blurred (Apple-style). */}
        <button
          type="button"
          aria-label="Закрыть поиск"
          tabIndex={-1}
          className="absolute inset-0 bg-[rgba(240,238,234,0.72)] backdrop-blur-md"
          onClick={close}
        />
        <div
          ref={containerRef}
          className={cn(
            "relative w-full bg-white animate-in slide-in-from-top-2 duration-200",
            "max-sm:flex max-sm:h-[100dvh] max-sm:flex-col",
            "sm:border-b sm:border-[rgba(20,18,16,0.08)] sm:shadow-[0_24px_50px_-34px_rgba(20,18,16,0.28)]",
          )}
          onClick={(e) => e.stopPropagation()}
        >
          <div
            className={cn(
              "mx-auto flex w-full max-w-[760px] flex-col px-4 sm:px-6",
              "max-sm:min-h-0 max-sm:flex-1 max-sm:pt-[calc(env(safe-area-inset-top)+12px)]",
              "sm:pb-10 sm:pt-8",
            )}
          >
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <SearchInput
                  value={query}
                  onChange={setQuery}
                  loading={(loading || debouncing) && queryTrim.length >= 2}
                  open={open}
                  variant="panel"
                  placeholder="Поиск по mamaGo"
                />
              </div>
              <button
                type="button"
                onClick={close}
                className="h-11 shrink-0 text-[16px] font-medium text-[#c24e22] sm:hidden"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={close}
                aria-label="Закрыть поиск"
                className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#6b635a] transition-colors hover:bg-neutral-100 hover:text-neutral-900 sm:inline-flex"
              >
                <X className="h-5 w-5" aria-hidden />
              </button>
            </div>
            {trimmed.length >= 2 && citySlug ? (
              <button
                type="button"
                className="mt-3 flex min-h-11 w-full items-center gap-2 text-left text-[15px] font-medium text-[#c24e22] hover:underline sm:min-h-9"
                onClick={() => { router.push(`/${citySlug}/search?${new URLSearchParams({ q: query.trim() })}`); close(); }}
              >
                Показать все результаты
                <ArrowRight className="h-4 w-4" aria-hidden />
              </button>
            ) : null}
            <SearchResults
              query={query}
              trimmedQuery={queryTrim}
              loading={loading || debouncing}
              results={results}
              activeIndex={activeIndex}
              onPopularPick={(term) => setQuery(term)}
              onSelectResult={navigateTo}
              onLastResultNavigate={navigateToLastResult}
              quickLinks={buildSearchQuickLinks(citySlug)}
              onQuickLinkNavigate={close}
            />
          </div>
        </div>
      </div>
    </Portal>
  );
}
