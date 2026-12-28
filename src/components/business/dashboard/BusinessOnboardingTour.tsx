"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, X } from "lucide-react";

const STEPS = [
  {
    anchor: "intro",
    title: "Это ваш бизнес-кабинет",
    description: "Здесь вы взаимодействуете со своими публикациями, заявками и отзывами от клиентов.",
  },
  {
    anchor: "create",
    title: "Создавайте публикации",
    description: "Место — для вашей площадки, событие — для мероприятий, предложение — для услуг, занятий и лагерей.",
  },
  {
    anchor: "benefits",
    title: "Следите за результатами",
    description: "После публикации появятся просмотры, сохранения и обращения. Доступность показателей зависит от типа публикации.",
  },
] as const;

type TourAction = "tour_complete" | "tour_skip";
type SpotlightRect = { x: number; y: number; width: number; height: number };

function firstVisibleTourTarget(selector: string): HTMLElement | undefined {
  return Array.from(document.querySelectorAll<HTMLElement>(selector)).find(
    (element) => element.getClientRects().length > 0,
  );
}

/** Scroll spotlight targets into the viewport above the fixed tour card. */
function scrollTourTargetsIntoView(elements: HTMLElement[]) {
  if (elements.length === 0) return;

  let top = Infinity;
  let bottom = -Infinity;
  for (const element of elements) {
    const rect = element.getBoundingClientRect();
    top = Math.min(top, rect.top);
    bottom = Math.max(bottom, rect.bottom);
  }

  const paddingTop = 24;
  // Keep room for the fixed tour dialog so highlights are not covered.
  const dialogReserve = Math.min(300, Math.round(window.innerHeight * 0.42));
  const safeBottom = window.innerHeight - dialogReserve;
  if (top >= paddingTop && bottom <= safeBottom) return;

  const absoluteTop = top + window.scrollY;
  const absoluteBottom = bottom + window.scrollY;
  const available = Math.max(120, safeBottom - paddingTop);
  const unionHeight = absoluteBottom - absoluteTop;
  const nextY =
    unionHeight <= available
      ? absoluteTop - paddingTop - (available - unionHeight) / 2
      : absoluteTop - paddingTop;

  window.scrollTo({ top: Math.max(0, nextY), behavior: "smooth" });
}

export async function sendBusinessOnboardingAction(action: "start" | "public_open" | TourAction) {
  try {
    const result = await fetch("/api/business/onboarding-progress", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
      keepalive: action === "public_open",
    });
    return result.ok;
  } catch {
    return false;
  }
}

/** Non-blocking contextual tour. Never intercepts the underlying editor flow. */
export function BusinessOnboardingTour({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(0);
  const nextButton = useRef<HTMLButtonElement>(null);
  const maskId = useId().replace(/:/g, "");
  const [spotlights, setSpotlights] = useState<SpotlightRect[]>([]);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });

  useEffect(() => {
    if (!open) return;
    setIndex(0);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const selectors =
      index === 0
        ? []
        : index === 1
          ? ['[data-business-tour-target="create-header"]', '[data-business-tour-target="create-button"]']
          : ['[data-business-tour-target="publications"]', '[data-business-tour-target="leads"]'];
    const targets = selectors
      .map((selector) => firstVisibleTourTarget(selector))
      .filter((element): element is HTMLElement => Boolean(element));
    scrollTourTargetsIntoView(targets);

    nextButton.current?.focus({ preventScroll: true });

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        void finish("tour_skip");
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);

    };
    // We intentionally track the step rather than the finish callback identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, index]);

  useEffect(() => {
    if (!open) return;
    let frame = 0;
    const update = () => {
      const selectors = index === 0
        ? ['[data-business-tour-target="dashboard"], [data-business-tour-target="mobile-navigation"]', '[data-business-tour-target="notifications"]']
        : index === 1
          ? ['[data-business-tour-target="create-header"]', '[data-business-tour-target="create-button"]']
          : ['[data-business-tour-target="publications"]', '[data-business-tour-target="leads"]'];
      const targets = selectors
        .map((selector) => firstVisibleTourTarget(selector))
        .filter((element): element is HTMLElement => Boolean(element));
      setSpotlights(targets.map((element) => {
        const rect = element.getBoundingClientRect();
        return { x: Math.max(0, rect.left - 5), y: Math.max(0, rect.top - 5), width: rect.width + 10, height: rect.height + 10 };
      }));
      setViewport({ width: window.innerWidth, height: window.innerHeight });
    };
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(update); };
    schedule();
    // Smooth scroll finishes after the first paint — refresh spotlights once settled.
    const settled = window.setTimeout(schedule, 360);
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, true);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(settled);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, true);
    };
  }, [open, index]);

  // Leave the tour when the user starts the real publication flow so the picker is never covered by the tour mask.
  useEffect(() => {
    if (!open || index !== 1) return;
    const onCreateClick = (event: MouseEvent) => {
      if (!(event.target instanceof Element)) return;
      if (!event.target.closest('[data-business-tour-target="create-header"], [data-business-tour-target="create-button"]')) return;
      void sendBusinessOnboardingAction("tour_skip");
      onClose();
    };
    document.addEventListener("click", onCreateClick, true);
    return () => document.removeEventListener("click", onCreateClick, true);
  }, [open, index, onClose]);

  function finish(action: TourAction) {
    void sendBusinessOnboardingAction(action);
    onClose();
  }

  if (!open) return null;

  return (
    <>
    {viewport.width > 0 && (
      <svg aria-hidden="true" className="pointer-events-none fixed inset-0 z-[90] h-dvh w-screen" viewBox={`0 0 ${viewport.width} ${viewport.height}`} preserveAspectRatio="none">
        <defs>
          <mask id={maskId}>
            <rect width={viewport.width} height={viewport.height} fill="white" />
            {spotlights.map((rect, i) => <rect key={i} x={rect.x} y={rect.y} width={rect.width} height={rect.height} rx="12" fill="black" />)}
          </mask>
        </defs>
        <rect width={viewport.width} height={viewport.height} fill="rgba(15, 23, 42, 0.70)" mask={`url(#${maskId})`} />
        {spotlights.map((rect, i) => <rect key={i} x={rect.x} y={rect.y} width={rect.width} height={rect.height} rx="12" fill="none" stroke="var(--primary)" strokeWidth="2" />)}
      </svg>
    )}
    <div
      role="dialog"
      aria-label="Знакомство с бизнес-кабинетом mamaGo"
      aria-modal="false"
      className="fixed bottom-[calc(var(--biz-bar,0px)+1rem)] right-4 z-[110] w-[calc(100%-2rem)] max-w-[440px] max-h-[calc(100dvh-var(--biz-bar,0px)-2rem)] overflow-y-auto rounded-[22px] border border-[#ECE6DD] bg-white p-5 shadow-2xl sm:bottom-7 sm:right-7"
    >
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#6F675F]">
          Знакомство с кабинетом · {index + 1} из {STEPS.length}
        </p>
        <button type="button" aria-label="Закрыть знакомство" onClick={() => finish("tour_skip")} className="rounded-[14px] p-1.5 text-[#6F675F] hover:bg-[#F6F1E9]">
          <X className="h-4 w-4" />
        </button>
      </div>
      <h3 className="mt-3 text-lg font-semibold text-[#141210]">{STEPS[index].title}</h3>
      <p className="mt-2 text-sm leading-relaxed text-[#5C544B]">{STEPS[index].description}</p>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={() => finish("tour_skip")} className="text-sm text-[#6F675F] hover:text-[#141210]">
          Пропустить
        </button>
        <div className="flex items-center gap-2">
          {index > 0 && (
            <button type="button" onClick={() => setIndex((value) => value - 1)} className="flex items-center gap-1 rounded-[18px] border border-[#ECE6DD] px-3 py-2 text-sm text-[#3A342E] hover:bg-[#FBF8F4]">
              <ArrowLeft className="h-4 w-4" /> Назад
            </button>
          )}
          <button ref={nextButton} type="button" onClick={() => index < STEPS.length - 1 ? setIndex((value) => value + 1) : finish("tour_complete")} className="flex items-center gap-1 rounded-[18px] bg-[#0369A1] px-4 py-2 text-sm font-medium text-white hover:bg-[#075985]">
            {index === STEPS.length - 1 ? "Завершить" : "Далее"}
            {index < STEPS.length - 1 && <ArrowRight className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </div>
    </>
  );
}
