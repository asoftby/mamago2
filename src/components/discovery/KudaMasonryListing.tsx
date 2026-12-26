"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { EventRow, EVENT_LISTING_IMAGE_SIZES, activityMockToEventCard, activityMockToEventRow } from "@/components/events";
import { AnalyticsCardViewTracker } from "@/components/analytics/AnalyticsCardViewTracker";

import {
  buildNextPageParams,
  listingPageHref,
  type FeedBucket,
  type KudaListingPage,
} from "@/lib/discovery/kudaListingPagination";
import { columnCountForWidth, distributeIntoColumns, estimateCardHeight, stackColumns } from "@/lib/discovery/orderedMasonry";
import { resolvePosterFrame } from "@/lib/media/posterFrame";
import type { ActivityMock } from "@/types/activity";
import type { ImplicitListingFilters } from "@/features/filters/discovery/discoveryFilterParams";

export type KudaListingItem = ActivityMock & { feedBucket: FeedBucket };

export type KudaListingProps = Omit<KudaListingPage<ActivityMock>, "items"> & {
  items: KudaListingItem[];
  /** Server-side filter signature of this render (see discoveryFiltersSignature). */
  filtersSignature: string;
};

type StoredListing = {
  items: KudaListingItem[];
  lastPage: number;
  totalPages: number;
  scrollY: number;
  savedAt: number;
};

const STORE_PREFIX = "mamago:kuda-listing:";
const STORE_TTL_MS = 30 * 60 * 1000;
/** Eager/high-priority covers: the first row(s) on phones and desktop. */
const PRIORITY_COUNT = 4;

type RowItem = { key: string; content: ReactNode; coverRatio: number };

const GAPS = "gap-x-5 sm:gap-x-6 lg:gap-x-8";

/**
 * Viewport-driven column count. `null` until the first client layout effect
 * (SSR + hydration render) and on phones, then 3 / 4 matching Tailwind `sm` / `md`.
 * Only matchMedia change events trigger updates (no per-resize work).
 */
function useColumnCount(): number | null {
  const [count, setCount] = useState<number | null>(null);
  useLayoutEffect(() => {
    const sm = window.matchMedia("(min-width: 640px)");
    const md = window.matchMedia("(min-width: 768px)");
    // На телефоне — обычный список строк, колонки только с `sm`.
    const update = () => setCount(sm.matches ? columnCountForWidth(md.matches ? 768 : 640) : null);
    update();
    sm.addEventListener("change", update);
    md.addEventListener("change", update);
    return () => {
      sm.removeEventListener("change", update);
      md.removeEventListener("change", update);
    };
  }, []);
  return count;
}

const ROW_GAP_PX = 40; // gap-y-10

/**
 * Ordered masonry: cards keep feed order and each goes to the shortest column
 * (estimated heights, see `orderedMasonry`). Append-only, so next pages never
 * move shown cards.
 *
 * All cards are children of ONE container and are only positioned, never
 * re-parented: changing the column count (or hydrating) updates classes and
 * inline offsets of the same DOM nodes, so React keeps every card instance
 * (no remount, no cover reload, no repeated view analytics).
 * - SSR / hydration (`columnCount == null`): plain responsive row grid, every
 *   card once, in feed order.
 * - Afterwards: container is `relative`, cards are `absolute`. Column
 *   assignment is the pure `distributeIntoColumns` (estimated heights); vertical
 *   offsets come from real heights read in one batch (no per-card observers).
 *   Re-layout runs on column-count change, on added cards and on container
 *   width change (one ResizeObserver on the container).
 *
 * Tab order follows feed order (DOM order), but visually the cards sit in
 * columns, so Tab jumps between columns; keeping DOM in feed order is what
 * makes SSR/SEO order exact. This is inherent to absolute masonry.
 */
function KudaListingRows({ items, columnCount }: { items: RowItem[]; columnCount: number | null }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const columns = useMemo(
    () =>
      columnCount == null
        ? null
        : distributeIntoColumns(
            items.map((item) => estimateCardHeight(item.coverRatio, columnCount)),
            columnCount,
          ),
    [items, columnCount],
  );

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    if (!columns) {
      // Окно сузили до телефона: убираем позиции колонок, карточки встают списком.
      container.style.height = "";
      Array.from(container.children as HTMLCollectionOf<HTMLElement>).forEach((card) => {
        card.style.width = "";
        card.style.transform = "";
      });
      return;
    }
    let lastWidth = -1;
    let frame = 0;
    const layout = () => {
      const width = container.clientWidth;
      lastWidth = width;
      const gapX = parseFloat(getComputedStyle(container).columnGap) || 0;
      const count = columns.length;
      const colWidth = (width - gapX * (count - 1)) / count;
      const cards = Array.from(container.children) as HTMLElement[];
      // Write widths first, then read heights once (single reflow).
      cards.forEach((card) => {
        card.style.width = `${colWidth}px`;
      });
      const heights = cards.map((card) => card.offsetHeight);
      const stacked = stackColumns(columns, heights, ROW_GAP_PX);
      cards.forEach((card, index) => {
        card.style.transform = `translate(${stacked.columnOf[index] * (colWidth + gapX)}px, ${stacked.tops[index]}px)`;
      });
      container.style.height = `${stacked.height}px`;
    };
    layout();
    const observer = new ResizeObserver(() => {
      if (container.clientWidth === lastWidth) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(layout);
    });
    observer.observe(container);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [columns]);

  const masonry = columns != null;
  return (
    <div
      ref={containerRef}
      className={
        masonry
          ? `relative ${GAPS}`
          : `grid grid-cols-1 items-start sm:grid-cols-3 sm:gap-y-10 md:grid-cols-4 ${GAPS}`
      }
    >
      {items.map(({ key, content }) => (
        <div key={key} className={masonry ? "absolute left-0 top-0 min-w-0" : "min-w-0"}>
          {content}
        </div>
      ))}
    </div>
  );
}

function readStored(key: string): StoredListing | null {
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredListing;
    if (!Array.isArray(parsed.items) || Date.now() - parsed.savedAt > STORE_TTL_MS) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeStored(key: string, value: StoredListing) {
  try {
    window.sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Quota / private mode: restoring is best-effort.
  }
}

function isBackForwardNavigation(): boolean {
  try {
    const entry = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    if (entry?.type === "back_forward") return true;
  } catch {
    // ignore
  }
  // App Router soft back navigation: the history entry carries our marker.
  return Boolean((window.history.state as { __kudaListing?: boolean } | null)?.__kudaListing);
}

/**
 * Afisha («Куда пойти») listing: SSR'd `?page=N` portion + infinite scroll.
 *
 * - SSR renders exactly the requested page (indexable, see CityShell). The
 *   client appends next pages from `/api/discovery/events/page` to the same
 *   same ordered masonry (shortest column first), so shown cards never move.
 * - Back from an event: loaded pages and scroll position
 *   are restored from sessionStorage (keyed by the listing URL).
 * - The «Популярное у других семей» layer keeps its position after all
 *   primary results; when it starts, it gets its own heading + grid.
 */
export function KudaMasonryListing({
  listing,
  citySlug,
  filterSummary,
  implicitFilters,
}: {
  listing: KudaListingProps;
  citySlug: string;
  filterSummary: string;
  /** Route-implied filters (category hub) — must reach every next-page request. */
  implicitFilters?: ImplicitListingFilters;
}) {
  const pathname = usePathname();
  const query = useSearchParams().toString();
  const storeKey = `${STORE_PREFIX}${pathname}?${query}`;
  const [items, setItems] = useState<KudaListingItem[]>(listing.items);
  const [lastPage, setLastPage] = useState(listing.page);
  const [totalPages, setTotalPages] = useState(listing.totalPages);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const columnCount = useColumnCount();
  const sentinelRef = useRef<HTMLDivElement>(null);
  const restoredRef = useRef(false);
  const pendingScrollRef = useRef<number | null>(null);

  // Server render changed (filters / page) → start over from it.
  const listingKey = `${listing.filtersSignature}|${listing.page}|${listing.items.map((item) => item.id).join(",")}`;
  const lastListingKeyRef = useRef(listingKey);
  useLayoutEffect(() => {
    if (lastListingKeyRef.current === listingKey) return;
    lastListingKeyRef.current = listingKey;
    setItems(listing.items);
    setLastPage(listing.page);
    setTotalPages(listing.totalPages);
    setFailed(false);
  }, [listingKey, listing.items, listing.page, listing.totalPages]);

  // Restore loaded pages + scroll on back navigation (before paint).
  useLayoutEffect(() => {
    if (restoredRef.current) return;
    restoredRef.current = true;
    const stored = readStored(storeKey);
    if (!stored || !isBackForwardNavigation()) return;
    const firstIds = listing.items.map((item) => item.id).join(",");
    const storedFirst = stored.items.slice(0, listing.items.length).map((item) => item.id).join(",");
    // Same server page and the same leading items → the stored pages still apply.
    if (firstIds !== storedFirst) return;
    setItems(stored.items);
    setLastPage(stored.lastPage);
    setTotalPages(stored.totalPages);
    pendingScrollRef.current = stored.scrollY;
  }, [storeKey, listing.items]);

  useLayoutEffect(() => {
    if (pendingScrollRef.current == null || columnCount == null) return;
    const y = pendingScrollRef.current;
    pendingScrollRef.current = null;
    window.scrollTo(0, y);
  }, [items, columnCount]);

  // Persist loaded pages + scroll; mark the history entry for soft back nav.
  const snapshotRef = useRef<StoredListing | null>(null);
  snapshotRef.current = { items, lastPage, totalPages, scrollY: 0, savedAt: 0 };
  useEffect(() => {
    const save = () => {
      const snapshot = snapshotRef.current;
      if (!snapshot) return;
      writeStored(storeKey, { ...snapshot, scrollY: window.scrollY, savedAt: Date.now() });
    };
    try {
      const state = (window.history.state ?? {}) as Record<string, unknown>;
      if (!state.__kudaListing) window.history.replaceState({ ...state, __kudaListing: true }, "");
    } catch {
      // ignore
    }
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(save);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pagehide", save);
    document.addEventListener("click", save, true);
    return () => {
      cancelAnimationFrame(frame);
      save();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pagehide", save);
      document.removeEventListener("click", save, true);
    };
  }, [storeKey]);

  const hasMore = lastPage < totalPages;

  const loadNext = useCallback(async () => {
    if (loading || !hasMore) return;
    setLoading(true);
    setFailed(false);
    try {
      const params = buildNextPageParams(window.location.search, {
        page: lastPage + 1,
        citySlug,
        pathname,
        implicitFilters,
      });
      const response = await fetch(`/api/discovery/events/page?${params.toString()}`, {
        credentials: "include",
        cache: "no-store",
      });
      if (!response.ok) throw new Error(String(response.status));
      const data = (await response.json()) as { page: number; totalPages: number; items: KudaListingItem[] };
      setItems((previous) => {
        const seen = new Set(previous.map((item) => item.id));
        return [...previous, ...data.items.filter((item) => !seen.has(item.id))];
      });
      setLastPage(data.page);
      setTotalPages(data.totalPages);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [loading, hasMore, lastPage, citySlug, pathname, implicitFilters]);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !hasMore || failed || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) void loadNext();
      },
      { rootMargin: "1200px 0px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, failed, loadNext]);

  const primary = useMemo(() => items.filter((item) => item.feedBucket === "primary"), [items]);
  const secondary = useMemo(() => items.filter((item) => item.feedBucket === "secondary"), [items]);

  const toMasonry = useCallback((list: KudaListingItem[], positionBase: number): RowItem[] =>
    list.map((activity, index) => {
      const position = positionBase + index;
      const card = activityMockToEventCard(activity, citySlug);
      const row = activityMockToEventRow(activity, citySlug);
      const frame = resolvePosterFrame(card.imageWidth, card.imageHeight);
      return {
        key: activity.id,
        coverRatio: frame.ratio,
        content: (
          <AnalyticsCardViewTracker
            threshold={0.5}
            dwellMs={1000}
            entityType={activity.analyticsEntityType ?? "EVENT"}
            entityId={activity.id}
            vertical="CITY"
            citySlug={citySlug}
            meta={{
        isPromoted: activity.isPromoted ?? false,
        crossRegionReason: activity.crossRegionReason ?? null,
        exposureId: activity.exposureId ?? null,
              section: "afisha",
              position,
              filterSummary,
              feedBucket: activity.feedBucket,
              format: activity.format ?? null,
              ageFrom: activity.ageFrom,
              ageTo: activity.ageTo,
              priceMin: activity.priceMin ?? null,
              priceMax: activity.priceMax ?? null,
              discoveryIntent: activity.discoveryIntent ?? null,
            }}
          >
            <EventRow
              {...row}
              imagePriority={activity.feedBucket === "primary" && position <= PRIORITY_COUNT}
              poster={{
                aspectRatio: String(frame.aspectRatio),
                objectTop: frame.objectPosition === "top",
                sizes: `(max-width: 639px) 105px, ${EVENT_LISTING_IMAGE_SIZES}`,
              }}
            />
          </AnalyticsCardViewTracker>
        ),
      };
    }),
    [citySlug, filterSummary],
  );
  const primaryRows = useMemo(() => toMasonry(primary, listing.offset), [toMasonry, primary, listing.offset]);
  const secondaryRows = useMemo(
    () => toMasonry(secondary, listing.offset + primary.length),
    [toMasonry, secondary, listing.offset, primary.length],
  );

  const nextHref = listingPageHref(pathname, query, lastPage + 1);
  const prevHref = listing.page > 1 ? listingPageHref(pathname, query, listing.page - 1) : null;

  return (
    <div className="space-y-8">
      {primary.length > 0 ? (
        <KudaListingRows items={primaryRows} columnCount={columnCount} />
      ) : null}

      {secondary.length > 0 && listing.secondaryHeading ? (
        <div className="space-y-4">
          <h2 className="px-1 text-[15px] font-semibold text-muted-foreground">{listing.secondaryHeading}</h2>
          <KudaListingRows items={secondaryRows} columnCount={columnCount} />
        </div>
      ) : null}

      <div ref={sentinelRef} aria-hidden className="h-px" />

      {/* Crawlable pagination; also the manual fallback when auto-loading fails. */}
      <nav aria-label="Страницы афиши" className="flex items-center justify-center gap-3 pb-4">
        {prevHref ? (
          <Link
            href={prevHref}
            rel="prev"
            className="rounded-full border border-border px-4 py-2 text-sm font-medium hover:border-foreground/40"
          >
            ← Предыдущие
          </Link>
        ) : null}
        {hasMore ? (
          <a
            href={nextHref}
            rel="next"
            onClick={(event) => {
              event.preventDefault();
              void loadNext();
            }}
            aria-busy={loading}
            className="rounded-full border border-border px-4 py-2 text-sm font-medium hover:border-foreground/40"
          >
            {loading ? "Загружаем…" : failed ? "Повторить загрузку" : "Показать ещё"}
          </a>
        ) : null}
      </nav>
    </div>
  );
}
