"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

/** Resting bottom of the plan pill (`12px + safe-area`). */
const PLAN_BOTTOM_PX = 12;
/** Beta tip sits 10px above the 56px plan capsule → 12 + 56 + 6 = 74. */
const BETA_ABOVE_PLAN_PX = 80;
/** How far the tip slides down when the plan tucks away (stays on-screen). */
const BETA_TUCK_DELTA_PX = BETA_ABOVE_PLAN_PX - PLAN_BOTTOM_PX;

const STORAGE_KEY = "beta-tip-dismissed";

/** Зазор между верхом плашки и плавающими кнопками над ней. */
const CLEARANCE_GAP_PX = 8;

/**
 * Пока плашка видна, публикует на `<html>` CSS-переменную: сколько места снизу окна она занимает
 * (её `bottom` + высота + зазор). Плавающие кнопки (например «Добавим что-нибудь?» на `/me/plan`)
 * поднимаются на это значение; после закрытия плашки переменная удаляется и кнопки опускаются.
 * Скрытая через CSS копия (другой брейкпоинт) имеет высоту 0 и переменную не задаёт.
 */
function usePublishBottomClearance(ref: RefObject<HTMLElement | null>, visible: boolean, cssVar: string) {
  useEffect(() => {
    const el = ref.current;
    if (!visible || !el) return;
    const root = document.documentElement;
    const update = () => {
      const height = el.offsetHeight;
      if (height === 0) {
        root.style.removeProperty(cssVar);
        return;
      }
      const bottom = parseFloat(getComputedStyle(el).bottom) || 0;
      root.style.setProperty(cssVar, `${Math.ceil(bottom + height + CLEARANCE_GAP_PX)}px`);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    window.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
      root.style.removeProperty(cssVar);
    };
  }, [ref, visible, cssVar]);
}

function useBetaTipVisible() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const showId = window.setTimeout(() => {
      if (!localStorage.getItem(STORAGE_KEY)) {
        setVisible(true);
      }
    }, 0);
    return () => window.clearTimeout(showId);
  }, []);

  function dismiss() {
    localStorage.setItem(STORAGE_KEY, "1");
    setVisible(false);
  }

  return { visible, dismiss };
}

function BetaTipContent({
  variant,
  onDismiss,
}: {
  variant: "mobile" | "desktop";
  onDismiss: () => void;
}) {
  const isMobile = variant === "mobile";

  return (
    <div
      className={cn(
        "flex items-center gap-3 pointer-events-auto",
        "border border-white/60",
        "bg-white/35 backdrop-blur-2xl backdrop-saturate-150",
        "text-neutral-800",
        isMobile
          ? [
              "rounded-full px-3 py-2.5 text-[12px] !gap-2",
              "shadow-[0_2px_16px_rgba(0,0,0,0.08),inset_0_1px_0_rgba(255,255,255,0.7)]",
            ]
          : [
              "h-12 whitespace-nowrap rounded-full px-5 text-[13px]",
              "shadow-[0_16px_30px_rgba(0,0,0,0.12),inset_0_1px_0_rgba(255,255,255,0.7)]",
            ],
      )}
    >
      <div className="leading-snug">
        Это beta версия. Что-то сломалось?{" "}
        <a
          href="https://t.me/shapovalovalexey"
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium underline underline-offset-2 decoration-neutral-500/60"
        >
          Напишите сюда
        </a>
      </div>
      <button
        onClick={onDismiss}
        className="shrink-0 flex items-center justify-center w-5 h-5 rounded-full bg-black/8 text-neutral-500 hover:bg-black/14 hover:text-neutral-700 transition-colors"
        aria-label="Закрыть"
      >
        <X size={11} strokeWidth={2.5} />
      </button>
    </div>
  );
}

/**
 * Мобильный баннер над «Мой план».
 * `tucked` — тот же scroll-сигнал, что у пилюли: опускается к низу, но остаётся видимым.
 */
export function BetaTipMobile({
  tucked = false,
  dockAbovePlan = true,
}: {
  tucked?: boolean;
  /** When false (no plan pill), sit near the bottom edge instead of above the pill. */
  dockAbovePlan?: boolean;
}) {
  const { visible, dismiss } = useBetaTipVisible();
  const ref = useRef<HTMLDivElement>(null);
  // Над пилюлей плана (dockAbovePlan) плашка живёт в общем стеке и места у края не занимает.
  usePublishBottomClearance(ref, visible, "--beta-tip-clearance-mobile");

  if (!visible) return null;

  const restingBottom = dockAbovePlan ? BETA_ABOVE_PLAN_PX : PLAN_BOTTOM_PX;

  return (
    <div
      ref={ref}
      data-beta-tip
      className="pointer-events-none fixed z-50 inset-x-4 flex justify-center transition-transform duration-[220ms] ease-out motion-reduce:transition-none lg:hidden"
      style={{
        bottom: `calc(${restingBottom}px + env(safe-area-inset-bottom, 0px))`,
        transform:
          tucked && dockAbovePlan
            ? `translate3d(0, ${BETA_TUCK_DELTA_PX}px, 0)`
            : "translate3d(0, 0, 0)",
      }}
    >
      <BetaTipContent variant="mobile" onDismiss={dismiss} />
    </div>
  );
}

/** Десктопный баннер — фиксирован внизу слева. */
export function BetaTip() {
  const { visible, dismiss } = useBetaTipVisible();
  const ref = useRef<HTMLDivElement>(null);
  usePublishBottomClearance(ref, visible, "--beta-tip-clearance-desktop");

  if (!visible) return null;

  return (
    <div ref={ref} className="hidden lg:flex fixed z-50 inset-x-0 bottom-4 justify-center animate-in fade-in slide-in-from-bottom-4 pointer-events-none">
      <BetaTipContent variant="desktop" onDismiss={dismiss} />
    </div>
  );
}
