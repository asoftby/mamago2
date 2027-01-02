"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { PUBLIC_SEARCH_DEBOUNCE_MS } from "@/lib/search/constants";
import { buildPublicSearchApiUrl } from "@/lib/search/buildPublicSearchApiUrl";
import { rememberLastOpenedPublicSearchResult } from "@/lib/search/recentPublicSearch";
import type { SearchResultItem as SearchResultItemType } from "@/lib/search/types";
import { buildSearchQuickLinks, orderSearchResultsForDisplay } from "@/lib/search/groupSearchResults";
import { ArrowRightIcon, CloseIcon } from "@/components/icons/solar";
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
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResultItemType[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const debounced = useDebouncedValue(query, PUBLIC_SEARCH_DEBOUNCE_MS);
  const trimmed = debounced.trim();
  const queryTrim = query.trim();
  const debouncing = queryTrim.length >= 2 && queryTrim !== trimmed;

  // Сбрасываем при открытии: во время закрытия содержимое должно оставаться на месте.
  useEffect(() => {
    if (open) {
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
  }, [open, results, trimmed, activeIndex, navigateTo]);

  useEffect(() => {
    if (results.length > 0 && activeIndex >= results.length) {
      setActiveIndex(results.length - 1);
    }
  }, [results, activeIndex]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {/* Телефон: лист снизу почти на весь экран (клавиатура не закроет результаты). Шире: окно сверху по центру.
          Выезд на четверть высоты, а не из-за экрана: iPhone прокручивает страницу к полю вне экрана. */}
      <SheetContent
        side="bottom"
        showCloseButton={false}
        aria-describedby={undefined}
        // Курсор сразу в строке. Без прокрутки: на iPhone она уводила страницу в белый экран.
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          inputRef.current?.focus({ preventScroll: true });
        }}
        overlayClassName="z-[200] bg-black/40 backdrop-blur-md"
        className="z-[200] h-[92dvh] gap-0 rounded-t-3xl border-t-0 bg-white px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 shadow-2xl max-lg:data-[state=open]:slide-in-from-bottom-[25%] lg:bottom-auto lg:top-[10vh] lg:mx-auto lg:h-auto lg:max-h-[80vh] lg:max-w-[640px] lg:rounded-3xl lg:pt-5 lg:data-[state=closed]:fade-out-0 lg:data-[state=closed]:slide-out-to-bottom-8 lg:data-[state=open]:fade-in-0 lg:data-[state=open]:slide-in-from-bottom-8"
      >
        <SheetTitle className="sr-only">Поиск</SheetTitle>
        <div aria-hidden className="mx-auto mb-3 h-1 w-10 shrink-0 rounded-full bg-[rgba(20,18,16,0.18)] lg:hidden" />
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <SearchInput
              inputRef={inputRef}
              value={query}
              onChange={setQuery}
              loading={(loading || debouncing) && queryTrim.length >= 2}
            />
          </div>
          <button
            type="button"
            onClick={close}
            aria-label="Закрыть поиск"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#F6F1E9] text-[#141210] transition-colors hover:bg-[#ECE6DD]"
          >
            <CloseIcon className="h-5 w-5" aria-hidden />
          </button>
        </div>
        {trimmed.length >= 2 && citySlug ? (
          <button
            type="button"
            className="mt-3 flex min-h-11 w-full items-center gap-2 text-left text-sm font-medium text-primary hover:underline sm:min-h-9"
            onClick={() => { router.push(`/${citySlug}/search?${new URLSearchParams({ q: query.trim() })}`); close(); }}
          >
            Показать все результаты
            <ArrowRightIcon className="h-4 w-4" aria-hidden />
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
      </SheetContent>
    </Sheet>
  );
}
