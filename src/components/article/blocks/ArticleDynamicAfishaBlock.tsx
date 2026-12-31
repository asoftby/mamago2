"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { TuningIcon } from "@/components/icons/solar";
import { ChipsRow } from "@/components/ui/chips-row";
import { ResponsiveOverlay } from "@/components/ui/responsive-overlay";
import { EventAdvancedFilters } from "@/components/discovery/EventAdvancedFilters";
import {
  LocalDiscoveryFilters,
  parseAppliedFromUrl,
  serializeAppliedToSearchParams,
} from "@/features/filters/discovery/filters.store";
import { eventListingFilterHref } from "@/lib/discovery/eventLandings";
import { ArticleDynamicAfishaCards } from "@/components/article/blocks/ArticleDynamicAfishaCards";
import type { KudaListingItem } from "@/components/discovery/KudaMasonryListing";

export type ArticleDynamicAfishaData = {
  citySlug: string;
  href: string;
  filterSummary: string;
  items: KudaListingItem[];
  /** Всего подходящих событий (показывается только первая страница). */
  total?: number;
};

/** Пять рядов по две карточки. */
const PAGE_SIZE = 10;
const DATE_CHIPS = [["TODAY", "Сегодня"], ["TOMORROW", "Завтра"], ["WEEKEND", "Выходные"]] as const;
const MORE_BUTTON = "flex h-14 w-full items-center justify-center rounded-full bg-[#F6F1E9] px-5 text-base font-semibold !text-[#141210] transition-colors hover:bg-[#ECE6DD]";

type Listing = { query: string; items: KudaListingItem[]; page: number; total: number };

const toQuery = (filters: ReturnType<typeof parseAppliedFromUrl>) =>
  serializeAppliedToSearchParams(new URLSearchParams(), filters).toString();

async function loadPage(citySlug: string, query: string, page: number): Promise<Listing> {
  const params = new URLSearchParams(query);
  params.set("listingCity", citySlug);
  params.set("page", String(page));
  params.set("size", String(PAGE_SIZE));
  const response = await fetch(`/api/discovery/events/page?${params}`);
  if (!response.ok) throw new Error("Не удалось загрузить афишу");
  const data = (await response.json()) as { items: KudaListingItem[]; total: number };
  return { query, items: data.items, page, total: data.total };
}

export function ArticleDynamicAfishaBlock({ data }: { data: ArticleDynamicAfishaData | null }) {
  return data ? <Afisha data={data} /> : null;
}

/** Афиша с условиями блока: чипы, окно фильтров и «Ещё» работают прямо в статье. */
function Afisha({ data }: { data: ArticleDynamicAfishaData }) {
  const [filters, setFilters] = useState(() => parseAppliedFromUrl(new URLSearchParams(data.href.split("?")[1] ?? "")));
  const [initialQuery] = useState(() => toQuery(filters));
  const [loaded, setLoaded] = useState<Listing | null>(null);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const query = toQuery(filters);

  // Первую страницу с условиями блока отдаёт сервер — запрос нужен только после изменения.
  const server: Listing = { query: initialQuery, items: data.items, page: 1, total: data.total ?? data.items.length };
  const listing = loaded?.query === query ? loaded : query === initialQuery ? server : null;

  useEffect(() => {
    if (query === initialQuery) return;
    let active = true;
    loadPage(data.citySlug, query, 1)
      .then((next) => { if (active) setLoaded(next); })
      .catch(() => { if (active) setLoaded({ query, items: [], page: 1, total: 0 }); });
    return () => { active = false; };
  }, [data.citySlug, query, initialQuery]);

  const showMore = async () => {
    if (!listing) return;
    setLoading(true);
    try {
      const next = await loadPage(data.citySlug, query, listing.page + 1);
      const seen = new Set(listing.items.map((item) => item.id));
      setLoaded({ ...next, items: [...listing.items, ...next.items.filter((item) => !seen.has(item.id))] });
    } finally {
      setLoading(false);
    }
  };

  const eventsHref = eventListingFilterHref(`/${data.citySlug}/events`, new URLSearchParams(query));
  const hasMore = listing != null && listing.page * PAGE_SIZE < listing.total;

  return (
    <LocalDiscoveryFilters value={filters} onChange={setFilters}>
      <section className="not-prose my-8 space-y-4 font-sans [&_a]:!no-underline [&_img]:!m-0" aria-label="Динамическая афиша">
        <div className="flex min-w-0 items-center gap-3">
          <button type="button" aria-label="Фильтры событий" aria-haspopup="dialog" onClick={() => setOpen(true)}
            className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[#F6F1E9] text-[#141210]">
            <TuningIcon className="h-5 w-5" />
          </button>
          <ChipsRow
            className="min-w-0"
            aria-label="Когда"
            items={DATE_CHIPS.map(([id, label]) => ({
              id,
              label,
              active: filters.whenPreset === id,
              onClick: () => setFilters({ ...filters, dateFrom: null, dateTo: null, whenPreset: filters.whenPreset === id ? null : id }),
            }))}
          />
        </div>
        {!listing ? (
          <p role="status" className="!m-0 py-5 text-sm text-[#6F675F]">Подбираем события…</p>
        ) : listing.items.length > 0 ? (
          <ArticleDynamicAfishaCards items={listing.items} citySlug={data.citySlug} filterSummary={query || "all"} />
        ) : (
          <p className="!m-0 rounded-2xl bg-[#F6F1E9] px-4 py-5 text-sm text-[#6F675F]">Сейчас нет актуальных мероприятий по этой теме.</p>
        )}
        {hasMore ? (
          <button type="button" disabled={loading} onClick={showMore} className={MORE_BUTTON}>
            {loading ? "Загружаем…" : "Ещё"}
          </button>
        ) : (
          <Link href={eventsHref} className={MORE_BUTTON}>Все мероприятия</Link>
        )}
      </section>
      <ResponsiveOverlay open={open} onOpenChange={setOpen} a11yTitle="Фильтры событий" title="Фильтры"
        bodyClassName="overflow-y-auto px-5 pb-28 lg:pb-0">
        {open ? <EventAdvancedFilters citySlug={data.citySlug} onApply={() => setOpen(false)} /> : null}
      </ResponsiveOverlay>
    </LocalDiscoveryFilters>
  );
}
