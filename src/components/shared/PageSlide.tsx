"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

/** Когда ушли с внутренней страницы: по этому предыдущая понимает, что в неё вернулись. */
let leftNestedAt = 0;

/**
 * Переход в раздел и обратно (настройки, история визитов): внутренняя страница въезжает справа,
 * при возврате предыдущая въезжает слева.
 */
export function PageSlide({ nested, children }: { nested: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (nested) return () => { leftNestedAt = Date.now(); };
    // Старый экран уже снят, новый ещё не нарисован.
    if (Date.now() - leftNestedAt < 1500) {
      ref.current?.classList.add("animate-in", "slide-in-from-left", "duration-300", "ease-out", "motion-reduce:animate-none");
    }
  }, [nested]);

  return (
    <div className="overflow-x-clip">
      <div ref={ref} className={nested ? "animate-in slide-in-from-right duration-300 ease-out motion-reduce:animate-none" : undefined}>
        {children}
      </div>
    </div>
  );
}
