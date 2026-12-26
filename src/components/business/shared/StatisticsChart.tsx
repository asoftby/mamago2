"use client";

import { useState, type KeyboardEvent, type PointerEvent } from "react";
import { scaleMax } from "@/lib/business/statisticsColumns";

const num = (value: number) => value.toLocaleString("ru-RU");
const short = (day: string) => `${day.slice(8, 10)}.${day.slice(5, 7)}`;

/**
 * Столбец на каждый день и шкала слева. Число дня показывается при наведении;
 * пальцем достаточно вести по графику, попадать в тонкий столбец не нужно.
 */
export function StatisticsChart({ daily, promoted = [] }: {
  daily: ReadonlyArray<{ day: string; opens: number }>;
  promoted?: ReadonlyArray<{ from: string; to: string }>;
}) {
  const [picked, setPicked] = useState<number | null>(null);
  const n = daily.length;
  const top = scaleMax(Math.max(0, ...daily.map((d) => d.opens)));
  const active = picked !== null && picked < n ? picked : null;
  const center = active === null ? 0 : ((active + 0.5) / n) * 100;
  const labels = n <= 7 ? daily : [daily[0]!, daily[Math.floor((n - 1) / 2)]!, daily[n - 1]!];

  const isPromoted = (day: string) => promoted.some((span) => day >= span.from && day <= span.to);

  function pick(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    setPicked(Math.min(n - 1, Math.max(0, Math.floor(((event.clientX - box.left) / box.width) * n))));
  }
  function step(event: KeyboardEvent) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const next = (active ?? n) + (event.key === "ArrowLeft" ? -1 : 1);
    setPicked(Math.min(n - 1, Math.max(0, next)));
  }

  return (
    <div className="mt-3 flex gap-2 text-[11px] tabular-nums text-[#6F675F]">
      <div aria-hidden className="mt-7 flex h-28 flex-col justify-between text-right leading-none">
        <span>{num(top)}</span><span>{num(top / 2)}</span><span>0</span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="relative h-7">
          <p aria-live="polite">
            {active !== null && <span style={{ left: center + "%", transform: `translateX(-${center}%)` }}
              className="absolute top-0 whitespace-nowrap rounded-full bg-[#141210] px-2.5 py-1 text-[12px] font-semibold text-white">
              {short(daily[active]!.day)} · {num(daily[active]!.opens)}
            </span>}
          </p>
        </div>
        <div role="group" tabIndex={0} aria-label="Просмотры по дням, стрелки переключают дни"
          onPointerDown={pick} onPointerMove={pick} onKeyDown={step} onBlur={() => setPicked(null)}
          onPointerLeave={(event) => { if (event.pointerType === "mouse") setPicked(null); }}
          className="relative h-28 touch-pan-y select-none rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-brand">
          <div aria-hidden className="absolute inset-0 flex flex-col justify-between">
            <span className="h-px bg-[#ECE6DD]" /><span className="h-px bg-[#ECE6DD]" /><span className="h-px bg-[#ECE6DD]" />
          </div>
          <div aria-hidden className={"relative flex h-full items-end " + (n > 45 ? "gap-px" : "gap-1")}>
            {daily.map((d, i) => <span key={d.day}
              className={"min-w-0 flex-1 rounded-t-sm " + (isPromoted(d.day)
                ? (i === active ? "bg-amber-600" : "bg-amber-400")
                : (i === active ? "bg-brand-active" : "bg-brand"))}
              style={{ height: (d.opens / top) * 100 + "%", minHeight: isPromoted(d.day) ? 4 : undefined }} />)}
          </div>
        </div>
        <div aria-hidden className="mt-1.5 flex justify-between">
          {labels.map((d) => <span key={d.day} className={n <= 7 ? "flex-1 text-center" : undefined}>{short(d.day)}</span>)}
        </div>
        {daily.some((d) => isPromoted(d.day)) && <p className="mt-2 flex items-center gap-1.5 text-[13px]">
          <span aria-hidden className="h-2.5 w-2.5 rounded-full bg-amber-400" /> Дни продвижения
        </p>}
      </div>
    </div>
  );
}
