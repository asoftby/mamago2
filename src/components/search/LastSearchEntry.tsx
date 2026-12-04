"use client";

import { Clock3 } from "lucide-react";
import type { LastPublicSearchResult } from "@/lib/search/recentPublicSearch";

const RESULT_TYPES: Record<LastPublicSearchResult["type"], string> = {
  activity: "Событие",
  offer: "Предложение",
  place: "Место",
  route: "Маршрут",
  article: "Статья",
};

/** Unified single-entry last search. Prefer the last visited page over a search-term chip. */
export function LastSearchEntry({
  result,
  fallbackQuery,
  onNavigate,
  onQueryPick,
}: {
  result: LastPublicSearchResult | null;
  fallbackQuery: string | null;
  onNavigate: (url: string) => void;
  onQueryPick: (query: string) => void;
}) {
  if (!result && !fallbackQuery) return null;

  return (
    <section aria-label="Последний поиск">
      <p className="mb-1.5 text-[13px] font-semibold text-[#6b635a] sm:text-[12.5px]">
        Недавние
      </p>
      {result ? (
        <button
          type="button"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onNavigate(result.url)}
          className="flex min-h-11 w-full items-start gap-3 py-2 text-left text-neutral-900 transition-colors hover:text-primary sm:min-h-9"
          title={result.title}
        >
          <Clock3 className="mt-1 h-4 w-4 shrink-0 text-[#8a8279]" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block line-clamp-2 text-[17px] leading-snug sm:text-[15px] sm:font-medium">{result.title}</span>
            <span className="mt-1 block truncate text-xs text-neutral-400">
              {RESULT_TYPES[result.type]} · «{result.query}»
            </span>
          </span>
        </button>
      ) : (
        <button
          type="button"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onQueryPick(fallbackQuery!)}
          title={fallbackQuery!}
          className="flex min-h-11 max-w-full items-center gap-3 truncate text-left text-[17px] text-neutral-900 transition-colors hover:text-primary sm:min-h-9 sm:text-[15px] sm:font-medium"
        >
          <Clock3 className="h-4 w-4 shrink-0 text-[#8a8279]" aria-hidden />
          {fallbackQuery}
        </button>
      )}
    </section>
  );
}
