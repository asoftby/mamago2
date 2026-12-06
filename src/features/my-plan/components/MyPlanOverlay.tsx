"use client";

import { lazy, Suspense, useRef } from "react";
import { ResponsiveOverlay } from "@/components/ui/responsive-overlay";

import { useMediaQuery } from "@/hooks/useMediaQuery";
import { MY_PLAN_V3_TOKENS } from "./v3/myPlanV3Tokens";
import { MY_PLAN_V3_SHEET_TOKENS } from "./v3/myPlanV3Tokens";



// Radix mounts the portal content on open; keep the immediate dialog/sheet shell
// and load the heavier plan/scenario UI only when that content is rendered.
const MyPlanPanelContent = lazy(() =>
  import("./MyPlanPanelContent").then((module) => ({ default: module.MyPlanPanelContent })),
);

function PlanPanelLoading() {
  return (
    <div role="status" className="flex min-h-[320px] flex-1 items-center justify-center">
      <div className="px-6 text-center">
        <div aria-hidden className="mx-auto mb-4 h-8 w-8 animate-spin rounded-full border-2 border-gray-300 border-t-primary motion-reduce:animate-none" />
        <p className="text-gray-600">Загружаем ваш план...</p>
      </div>
    </div>
  );
}

export interface MyPlanOverlayProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Единая оболочка «Мой план».
 * Desktop → Dialog (max-w ~572px — на ~10% шире 520px, закрытие по backdrop / Esc / X)
 * Mobile  → Bottom Sheet (swipe down, drag handle)
 * Контент: MyPlanPanelContent → PlanMainContent (авторизованные) или экран «Собрать день» (гость; без флага — приглашение войти).
 */
export function MyPlanOverlay({ open, onOpenChange }: MyPlanOverlayProps) {
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const touchStartY = useRef<number | null>(null);
  const touchCurrentY = useRef<number | null>(null);

  const onTouchStart: React.TouchEventHandler<HTMLButtonElement> = (e) => {
    touchStartY.current = e.touches[0]?.clientY ?? null;
    touchCurrentY.current = touchStartY.current;
  };
  const onTouchMove: React.TouchEventHandler<HTMLButtonElement> = (e) => {
    touchCurrentY.current = e.touches[0]?.clientY ?? null;
  };
  const onTouchEnd: React.TouchEventHandler<HTMLButtonElement> = () => {
    if (touchStartY.current == null || touchCurrentY.current == null) return;
    if (touchCurrentY.current - touchStartY.current > 56) onOpenChange(false);
    touchStartY.current = null;
    touchCurrentY.current = null;
  };

  const dragHandle = (
    <button
      type="button"
      aria-label="Потяните вниз, чтобы закрыть"
      className="absolute left-1/2 top-2 z-20 -translate-x-1/2 rounded-full p-2 md:hidden"
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onClick={() => onOpenChange(false)}
    >
      <span className="block h-1 w-12 rounded-full bg-neutral-300" />
    </button>
  );

  return (
    <ResponsiveOverlay
      open={open}
      onOpenChange={onOpenChange}
      a11yTitle="Мой план"
      variant="chromeless"
      dismissible={true}
      onInteractOutside={(event) => {
        // The Sonner undo action is portalled outside the Dialog/Sheet.
        // Its tap must restore the activity, not dismiss the entire My Plan modal.
        const target = event.detail.originalEvent.target;
        if (target instanceof Element && target.closest("[data-plan-delete-toast]")) {
          event.preventDefault();
        }
      }}
      showCloseButton={false}
      mobileTopSlot={dragHandle}
      heightMode="tall"
      dialogContentClassName="!max-w-[572px] !h-[min(90dvh,760px)] !min-h-0"
      bodyClassName="min-h-0 overflow-hidden"
    >
      <div
        style={{ ...MY_PLAN_V3_TOKENS, ...MY_PLAN_V3_SHEET_TOKENS }}
        className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-[var(--mp-bg)] text-[var(--mp-tx)]"
      >
        <Suspense fallback={<PlanPanelLoading />}>
          <MyPlanPanelContent
            open={open}
            layout={isDesktop ? "desktop" : "default"}
            onRequestClose={() => onOpenChange(false)}
          />
        </Suspense>
      </div>
    </ResponsiveOverlay>
  );
}
