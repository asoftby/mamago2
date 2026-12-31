"use client";

import { SECTION_TITLE_CLASS } from "@/features/city-home/components/HomeHeading";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { CloseIcon, SearchIcon } from "@/components/icons/solar";
import { SearchResultCard } from "@/components/search/SearchResultItem";
import { FindEntries } from "@/features/find/FindEntries";
import { dispatchOpenPublicSearch } from "@/lib/search/openPublicSearchEvent";
import { rememberLastOpenedPublicSearchResult } from "@/lib/search/recentPublicSearch";
import type { SearchResultItem } from "@/lib/search/types";
import { cn } from "@/lib/utils";

type Found = { query: string; page: number; results: SearchResultItem[]; totalPages: number; failed?: boolean };

/**
 * Экран «Найти»: входы в разделы, а с `?q=` — все результаты по запросу.
 * Сам поиск один на весь сервис: поле открывает общий SearchOverlay.
 */
export default function FindPage() {
  const { city } = useParams<{ city: string }>();
  const query = (useSearchParams().get("q") ?? "").trim().slice(0, 200);
  const [more, setMore] = useState({ query: "", page: 1 });
  const page = more.query === query ? more.page : 1;
  const [found, setFound] = useState<Found | null>(null);

  useEffect(() => {
    if (query.length < 2) return;

    const controller = new AbortController();
    const params = new URLSearchParams({ q: query, citySlug: city, mode: "full", page: String(page) });
    fetch(`/api/search?${params}`, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error("Search unavailable");
        return res.json() as Promise<{ results: SearchResultItem[]; totalPages: number }>;
      })
      .then(({ results, totalPages }) => {
        setFound((prev) => ({
          query,
          page,
          totalPages,
          results: page > 1 && prev?.query === query ? [...prev.results, ...results] : results,
        }));
      })
      .catch(() => {
        if (!controller.signal.aborted) setFound({ query, page, results: [], totalPages: 1, failed: true });
      });
    return () => controller.abort();
  }, [query, page, city]);

  const listing = query.length >= 2;
  const data = listing && found?.query === query ? found : null;

  return (
    <main className="mx-auto min-h-[60vh] w-full max-w-xl px-6 pb-10 pt-2 lg:pt-10">
      <h1 className={cn(SECTION_TITLE_CLASS, "mb-6")}>Найти</h1>
      <div className="flex h-[60px] items-center rounded-full bg-[#F6F1E9] pr-2">
        <button type="button" onClick={dispatchOpenPublicSearch} aria-haspopup="dialog" className="flex h-full min-w-0 flex-1 items-center gap-3 rounded-full pl-5 text-left text-[17px]">
          <SearchIcon className="h-[22px] w-[22px] shrink-0 text-[#5C544B]" />
          <span className={cn("truncate", query ? "text-[#141210]" : "text-[#8A8178]")}>{query || "Название или занятие"}</span>
        </button>
        {query ? (
          <Link href={`/${city}/search`} replace aria-label="Сбросить" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full">
            <CloseIcon className="h-[18px] w-[18px] text-[#141210]" />
          </Link>
        ) : null}
      </div>

      {!listing ? (
        <FindEntries citySlug={city} />
      ) : (
        <section aria-live="polite" className="mt-5">
          {!data ? (
            <p role="status" className="text-[17px] text-[#5C544B]">Ищем…</p>
          ) : data.results.length === 0 ? (
            <p className="text-[17px] leading-relaxed text-[#5C544B]">
              {data.failed ? "Поиск сейчас не работает. Попробуйте ещё раз." : "Ничего не нашли. Попробуйте другое слово."}
            </p>
          ) : (
            <>
              <ul>
                {data.results.map((result) => (
                  <li key={`${result.type}:${result.id}`}>
                    <SearchResultCard item={result} onNavigate={() => rememberLastOpenedPublicSearchResult(result, query)} />
                  </li>
                ))}
              </ul>
              {data.page < data.totalPages ? (
                <button type="button" onClick={() => setMore({ query, page: data.page + 1 })} className="mt-3 h-14 w-full rounded-full bg-[#F6F1E9] font-semibold text-[#141210]">
                  Показать ещё
                </button>
              ) : null}
            </>
          )}
        </section>
      )}
    </main>
  );
}
