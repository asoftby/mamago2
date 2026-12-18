"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

type HorizontalCardRowProps = {
  children: React.ReactNode;
  className?: string;
  /** Доп. отступ снизу для тени скролла */
  padded?: boolean;
  /** Контент слева от стрелок карусели (например текстовая ссылка «все события») */
  navLeading?: React.ReactNode;
  /** Align the desktop controls with the title even when the header has a subtitle. */
  headerHasSubtitle?: boolean;
  /** A quick-chip strip immediately precedes the carousel: keep desktop controls beside the heading. */
  headerHasQuickChips?: boolean;
  /** Render a shared, in-flow header; avoids positioned controls overlapping links. */
  headerTitle?: React.ReactNode;
  /** In-flow chips or shortcuts between the shared heading and the cards. */
  underHeader?: React.ReactNode;
  /** Journal uses a single responsive list/carousel, including one save control per article. */
  mobileList?: boolean;
};

/**
 * Горизонтальный ряд карточек с нативным скроллом (паттерн как в Airbnb-лентах).
 */
export function HorizontalCardRow({
  children,
  className,
  padded = true,
  navLeading,
  headerHasSubtitle = false,
  headerHasQuickChips = false,
  headerTitle,
  underHeader,
  mobileList = false,
}: HorizontalCardRowProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);

  const updateButtons = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    // Small epsilon for fractional pixels.
    const eps = 2;
    setCanLeft(el.scrollLeft > eps);
    setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - eps);
  }, []);

  useEffect(() => {
    updateButtons();
    const el = scrollerRef.current;
    if (!el) return;
    const onScroll = () => updateButtons();
    el.addEventListener("scroll", onScroll, { passive: true });
    const ro = new ResizeObserver(() => updateButtons());
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", onScroll);
      ro.disconnect();
    };
  }, [updateButtons]);

  const scrollByPage = (dir: "left" | "right") => {
    const el = scrollerRef.current;
    if (!el) return;
    const cards = Array.from(el.children) as HTMLElement[];
    if (cards.length === 0) return;

    // Move by the number of full cards currently visible: two on phones,
    // four on wide event rows. Using card positions keeps snap points exact.
    const scrollerLeft = el.getBoundingClientRect().left;
    const positions = cards.map(
      (card) => card.getBoundingClientRect().left - scrollerLeft + el.scrollLeft,
    );
    const cardWidth = cards[0].getBoundingClientRect().width;
    const gap = cards.length > 1 ? Math.max(0, positions[1] - positions[0] - cardWidth) : 0;
    const visibleCount = Math.max(
      1,
      Math.floor((el.clientWidth + gap + 1) / (cardWidth + gap)),
    );
    const currentIndex = positions.reduce(
      (current, position, index) => (position <= el.scrollLeft + 2 ? index : current),
      0,
    );
    const direction = dir === "left" ? -1 : 1;
    const targetIndex = Math.max(0, Math.min(cards.length - 1, currentIndex + direction * visibleCount));
    el.scrollTo({ left: positions[targetIndex], behavior: "smooth" });
  };

  const navigationControls = (
    // Mobile (< sm) scrolls with a finger, so paging buttons are shown from sm up only.
    <div className="hidden shrink-0 items-center gap-2 sm:flex">
      <button
        type="button"
        onClick={() => scrollByPage("left")}
        disabled={!canLeft}
        aria-label="Предыдущие публикации"
        className={cn(
          "inline-flex size-9 shrink-0 items-center justify-center rounded-full",
          "bg-muted text-foreground transition-colors hover:bg-muted/80",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
          !canLeft && "cursor-default opacity-30",
        )}
      >
        <ChevronLeft className="size-4" strokeWidth={1.75} aria-hidden />
      </button>
      <button
        type="button"
        onClick={() => scrollByPage("right")}
        disabled={!canRight}
        aria-label="Следующие публикации"
        className={cn(
          "inline-flex size-9 shrink-0 items-center justify-center rounded-full",
          "bg-muted text-foreground transition-colors hover:bg-muted/80",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
          !canRight && "cursor-default opacity-30",
        )}
      >
        <ChevronRight className="size-4" strokeWidth={1.75} aria-hidden />
      </button>
    </div>
  );

  return (
    <div className={cn("relative -mx-4 px-4 sm:mx-0 sm:px-0", padded && "pb-1")}>
      {headerTitle ? (
        <div className="mb-[18px] flex min-h-9 flex-row items-start justify-between gap-3 sm:min-h-11 sm:flex-wrap sm:items-center">
          <div className="min-w-0">{headerTitle}</div>
          {/* Mobile: one row — title left, round arrow link top-right. sm+: text link + paging buttons on the right. */}
          <div className="flex shrink-0 items-center justify-end gap-4">
            {navLeading}
            {navigationControls}
          </div>
        </div>
      ) : navLeading ? (
        <div className={cn(
          "mb-4 flex min-h-9 items-center justify-between gap-3 px-1 sm:px-0",
          "lg:absolute lg:right-0 lg:mb-0 lg:px-0",
          headerHasQuickChips
            ? headerHasSubtitle ? "lg:-top-[130px]" : "lg:-top-[112px]"
            : headerHasSubtitle ? "lg:-top-[70px]" : "lg:-top-[52px]",
        )}>
          <div className="min-w-0">{navLeading}</div>
          {navigationControls}
        </div>
      ) : (
        <div className={cn("absolute right-0 hidden lg:flex", headerHasQuickChips ? "-top-[108px]" : "-top-12")}>
          {navigationControls}
        </div>
      )}

      {underHeader ? <div>{underHeader}</div> : null}
      <div
        role={mobileList ? "list" : undefined}
        aria-label={mobileList ? "Статьи" : undefined}
        ref={scrollerRef}
        className={cn(
          // A flex pseudo-item creates a real scrollable end gutter on every breakpoint.
          // Padding alone may be swallowed by the scroll container, clipping the last card.
          "flex flex-nowrap gap-3 sm:gap-4 lg:gap-6 overflow-x-auto no-scrollbar pb-2 snap-x snap-mandatory",
          "scroll-ps-4 scroll-pe-4 after:content-[''] after:block after:w-4 after:shrink-0 sm:after:w-6 lg:after:w-8",
          mobileList && "max-sm:flex-col max-sm:gap-0 max-sm:overflow-x-visible max-sm:snap-none max-sm:divide-y max-sm:divide-[rgba(20,18,16,0.08)] max-sm:after:hidden",
          className,
        )}
        style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
      >
        {children}
      </div>
    </div>
  );
}
