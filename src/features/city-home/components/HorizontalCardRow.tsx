"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeftIcon, ChevronRightIcon } from "@/components/icons/solar";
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
};

const PAGE_BUTTON = "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F6F1E9] text-[#141210] outline-none hover:bg-[#ECE6DD] focus-visible:ring-2 focus-visible:ring-[#EF8759] disabled:cursor-default disabled:opacity-45";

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

  // Cards arriving later (personal feed) change the scroll width, not the scroller box.
  useEffect(() => { updateButtons(); }, [children, updateButtons]);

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
      <button type="button" onClick={() => scrollByPage("left")} disabled={!canLeft} aria-label="Предыдущие публикации" className={PAGE_BUTTON}>
        <ChevronLeftIcon className="h-[18px] w-[18px]" />
      </button>
      <button type="button" onClick={() => scrollByPage("right")} disabled={!canRight} aria-label="Следующие публикации" className={PAGE_BUTTON}>
        <ChevronRightIcon className="h-[18px] w-[18px]" />
      </button>
    </div>
  );

  return (
    <div className={cn("relative -mx-4 px-4 sm:mx-0 sm:px-0", padded && "pb-1")}>
      {headerTitle ? (
        // Title with its «в раздел» arrow on the left; paging on the far right (desktop).
        <div className="mb-3.5 flex min-h-10 items-center justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-center justify-between gap-3 sm:flex-none sm:justify-start">
            <div className="min-w-0">{headerTitle}</div>
            {navLeading}
          </div>
          {navigationControls}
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
        ref={scrollerRef}
        className={cn(
          // A flex pseudo-item creates a real scrollable end gutter on every breakpoint.
          // Padding alone may be swallowed by the scroll container, clipping the last card.
          "flex flex-nowrap gap-3 sm:gap-4 lg:gap-6 overflow-x-auto no-scrollbar pb-2 snap-x snap-mandatory",
          "scroll-ps-4 scroll-pe-4 after:content-[''] after:block after:w-4 after:shrink-0 sm:after:w-6 lg:after:w-8",
          className,
        )}
        style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
      >
        {children}
      </div>
    </div>
  );
}
