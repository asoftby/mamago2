"use client";

import { Plus } from "@/components/icons/solar";

/**
 * Обычный отступ снизу, но не ниже места, которое занимает открытая beta-плашка.
 * PublicFooter plan clearance uses the same max() so footer nav stays above this bar.
 */
const FLOATING_PADDING_BOTTOM =
  "max(calc(env(safe-area-inset-bottom, 0px) + 5.25rem), var(--beta-tip-clearance-mobile, 0px), var(--beta-tip-clearance-desktop, 0px))";

interface PlanStickyCounterProps {
  compact?: boolean;
  onAdd?: () => void;
  /** Страница плана (`/me/plan`): кнопка парит над окном (fixed), а не внутри шторки виджета (absolute). */
  floating?: boolean;
}

/**
 * Кнопка добавления дела: в виджете — плашка «Добавим что-нибудь?», на странице плана — круглый плюс.
 */
export function PlanStickyCounter({ onAdd, floating = false }: PlanStickyCounterProps) {
  if (!onAdd) return null;

  // Страница плана: круглая кнопка «Новое дело» в правом нижнем углу.
  if (floating) {
    return (
      <div style={{ paddingBottom: FLOATING_PADDING_BOTTOM }} className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-5">
        <div className="mx-auto flex w-full max-w-[1200px] justify-end">
          <button
            type="button"
            onClick={onAdd}
            aria-label="Новое дело"
            className="pointer-events-auto flex h-[60px] w-[60px] cursor-pointer items-center justify-center rounded-full bg-primary text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          >
            <Plus className="h-7 w-7" strokeWidth={2.2} aria-hidden />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-[var(--mp-bg)] from-60% to-transparent px-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-6">
      <button
        type="button"
        onClick={onAdd}
        className="group pointer-events-auto relative flex min-h-[62px] w-full items-center gap-3 overflow-hidden rounded-[20px] border border-[#f7d2c0] bg-[var(--mp-ac-soft)] py-2 pl-[18px] pr-2 text-left text-[15px] font-semibold tracking-[-.01em] text-[var(--mp-tx)] transition-colors hover:bg-[#ffdfcf] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <span className="flex-1">Добавим что-нибудь?</span>
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-[var(--mp-ac)] text-white transition-transform group-hover:scale-105">
          <Plus className="h-5 w-5" strokeWidth={2.4} aria-hidden />
        </span>
      </button>
    </div>
  );
}
