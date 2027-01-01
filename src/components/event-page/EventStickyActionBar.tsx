"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { renderCurrencyText } from "@/components/icons/BelarusianRubleIcon";
import { formatCompactPrice, getPublicationPriceParts } from "@/components/shared/PublicationPriceDisplay";
import Link from "next/link";
import { HeartFilledIcon, HeartIcon } from "@/components/icons/solar";

export interface EventStickyActionBarProps {
  ctaRef?: React.RefObject<HTMLElement | null>;
  sessionLine?: string;
  priceLabel: string;
  /** За что цена: «Разовое занятие», «Абонемент: 8 занятий». */
  priceCaption?: string;
  primaryLabel: string;
  primaryHref?: string;
  onPrimary: () => void;
  /** Открыть модалку записи (режим simple-booking / time-slots) */
  onBook?: () => void;
  /** Подпись кнопки записи; по умолчанию «Записаться». */
  bookLabel?: string;
  /** Own active booking (private): replaces the book button with a link to «Мои записи». */
  bookedState?: { text: string; shortText: string; href: string } | null;
  /** Если передан — показывает сердечко-кнопку рядом с primary */
  onPlan?: () => void;
  isPlanned?: boolean;
  isPrimaryLoading?: boolean;
  isPlanLoading?: boolean;
  isPrimaryDisabled?: boolean;
  /** Если false — кнопка «Купить» не отображается нигде */
  hasPurchaseUrl?: boolean;
  /** Unit after the price; null hides it (e.g. party offers are not sold per ticket). */
  priceSuffix?: string | null;
  /** Pages with a sticky decision column do not need the desktop top bar. */
  hideDesktopBar?: boolean;
  className?: string;
}

export function EventStickyActionBar({
  ctaRef,
  sessionLine,
  priceLabel,
  priceCaption,
  primaryLabel,
  primaryHref,
  onPrimary,
  onBook,
  bookLabel = "Записаться",
  bookedState,
  onPlan,
  isPlanned = false,
  isPrimaryLoading = false,
  isPlanLoading = false,
  hasPurchaseUrl = true,
  priceSuffix = null,
  hideDesktopBar = false,
  className,
}: EventStickyActionBarProps) {
  const [ctaPassed, setCtaPassed] = useState(false);

  /* Show desktop top-bar when CTA scrolls out of view */
  useEffect(() => {
    const el = ctaRef?.current;
    const syncFromScroll = () => {
      if (el) {
        setCtaPassed(el.getBoundingClientRect().bottom <= 0);
        return;
      }
      setCtaPassed(window.scrollY > 280);
    };
    syncFromScroll();
    if (!("IntersectionObserver" in window) || !el) {
      window.addEventListener("scroll", syncFromScroll, { passive: true });
      return () => window.removeEventListener("scroll", syncFromScroll);
    }
    const observer = new IntersectionObserver(
      ([entry]) => setCtaPassed(!(entry?.isIntersecting ?? true)),
      { threshold: 0 },
    );
    observer.observe(el);
    window.addEventListener("scroll", syncFromScroll, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", syncFromScroll);
    };
  }, [ctaRef]);

  /* ── Desktop top sticky bar (shown when CTA is out of view) ── */
  const TopBar = (
    <div
      className={cn(
        "fixed inset-x-0 top-0 z-40 hidden lg:block",
        "transition-transform duration-200 ease-out",
        ctaPassed ? "translate-y-0 pointer-events-auto" : "-translate-y-full pointer-events-none",
        "border-b border-[rgba(20,18,16,0.10)] bg-[rgba(250,247,241,0.95)] backdrop-blur-md",
        "shadow-[0_4px_20px_rgba(20,18,16,0.08)]",
        "py-3",
        className,
      )}
      role="region"
      aria-label="Действия с событием"
      aria-hidden={!ctaPassed}
    >
      <div className="mx-auto flex w-full max-w-[1200px] items-center gap-4 px-4 sm:px-6 lg:px-8">
        <div className="min-w-0 flex-1">
          {sessionLine && (
            <p className="truncate font-mono text-[11px] uppercase tracking-[0.06em] text-[#E86A3A]">
              {sessionLine}
            </p>
          )}
          {priceCaption ? <p className="truncate text-[12px] text-[#6F675F]">{priceCaption}</p> : null}
          {(() => {
            const { prefix, amount, suffix } = getPublicationPriceParts(priceLabel);
            return (
              <div className="flex items-baseline gap-1">
                {prefix && <span className="font-pt-serif text-[17px]">{prefix}</span>}
                <span style={{ fontFamily: "var(--font-display)", fontSize: 36, fontWeight: 400, lineHeight: 1, letterSpacing: "-0.03em", color: "#141210" }}>
                  {amount}
                </span>
                {suffix ? (
                  <span className="text-[11px] text-[rgba(20,18,16,0.55)]" style={{ fontFamily: "var(--font-sans)" }}>
                    {renderCurrencyText(suffix, { iconSize: "md" })}
                  </span>
                ) : null}
              </div>
            );
          })()}
        </div>
        <div className="flex shrink-0 items-center gap-2.5">
          {/* Buy / Book button */}
          {(hasPurchaseUrl || onBook) && (
            hasPurchaseUrl ? (
              <a
                href={primaryHref}
                target="_blank"
                rel="noopener noreferrer"
                onClick={onPrimary}
                className="inline-flex h-10 items-center gap-2 rounded-full bg-[#E86A3A] px-5 text-[14px] font-semibold text-white transition-colors hover:bg-primary-hover"
              >
                {isPrimaryLoading ? (
                  <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                ) : (
                  <>{primaryLabel}</>
                )}
              </a>
            ) : bookedState ? (
              <Link
                href={bookedState.href}
                title={bookedState.text}
                className="inline-flex h-10 items-center gap-2 rounded-full border border-[#E86A3A] bg-[#FFE8DC] px-5 text-[14px] font-semibold text-[#141210]"
              >
                {bookedState.shortText}
              </Link>
            ) : (
              <button
                type="button"
                onClick={onBook}
                className="inline-flex h-10 items-center gap-2 rounded-full bg-[#E86A3A] px-5 text-[14px] font-semibold text-white transition-colors hover:bg-primary-hover"
              >
                {bookLabel}
              </button>
            )
          )}
          {/* Plan / heart button */}
          {onPlan && (
            <button
              type="button"
              onClick={onPlan}
              disabled={isPlanLoading}
              aria-label={isPlanned ? "В плане" : "Добавить в план"}
              className={cn(
                "flex h-10 w-10 shrink-0 items-center justify-center rounded-full border transition-colors",
                isPlanned
                  ? "border-[#E86A3A] bg-[#FFE8DC] text-[#E86A3A]"
                  : "border-[rgba(20,18,16,0.18)] text-[rgba(20,18,16,0.45)] hover:border-[#141210] hover:text-[#141210]",
              )}
            >
              {isPlanLoading ? (
                <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
              ) : (
                isPlanned ? <HeartFilledIcon className="h-4 w-4 text-[#E86A3A]" /> : <HeartIcon className="h-4 w-4" />
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );

  /* ── Mobile bottom bar (always visible on small screens) ── */
  const BottomBar = (
    <div
      className={cn(
        "fixed inset-x-0 bottom-0 z-40 flex lg:hidden",
        "items-center gap-4 px-6 py-3",
        "border-t border-[rgba(20,18,16,0.10)] bg-white",
        "pb-[calc(0.75rem+env(safe-area-inset-bottom))]",
      )}
      role="region"
      aria-label="Действия с событием"
    >
      <div className="min-w-0 flex-1">
        {priceCaption ? <div className="truncate text-[12px] leading-tight text-[#6F675F]">{priceCaption}</div> : null}
        <div className="truncate text-[21px] font-semibold leading-tight tracking-[-0.015em] text-[#141210]">
          {renderCurrencyText(formatCompactPrice(priceLabel), { iconSize: "digit" })}
          {priceSuffix ? <span className="text-[13px] font-normal text-[#5C544B]"> · {priceSuffix}</span> : null}
        </div>
        {sessionLine && <div className="truncate text-[14.5px] text-[#5C544B]">{sessionLine}</div>}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {hasPurchaseUrl ? (
          <a
            href={primaryHref}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onPrimary}
            className="inline-flex h-14 shrink-0 items-center gap-2 rounded-full bg-primary px-7 text-[17px] font-semibold text-white transition-colors hover:bg-primary-hover active:translate-y-px"
          >
            {isPrimaryLoading ? (
              <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
            ) : (
              <>{primaryLabel}</>
            )}
          </a>
        ) : bookedState ? (
          <Link
            href={bookedState.href}
            title={bookedState.text}
            className="inline-flex h-14 shrink-0 items-center gap-2 rounded-full border border-primary bg-[#FFE8DC] px-5 text-[15px] font-semibold text-[#141210]"
          >
            {bookedState.shortText}
          </Link>
        ) : onBook ? (
          <button
            type="button"
            onClick={onBook}
            className="inline-flex h-14 shrink-0 items-center gap-2 rounded-full bg-primary px-7 text-[17px] font-semibold text-white transition-colors hover:bg-primary-hover active:translate-y-px"
          >
            {bookLabel}
          </button>
        ) : null}
      </div>
    </div>
  );

  return (
    <>
      {hideDesktopBar ? null : TopBar}
      {BottomBar}
    </>
  );
}
