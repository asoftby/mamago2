"use client";

import { useId, useState, type ReactNode } from "react";
import { ChevronDown } from "@/components/icons/solar";
import { cn } from "@/lib/utils";

/** Строка «открыто / закрыто»; неделя раскрывается по нажатию на неё. */
export function OpeningHoursSchedule({ summary, children }: { summary: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();

  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-14 w-full items-center justify-between gap-3 py-2.5 text-left text-[#141210] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141210]"
      >
        {summary}
        <span className="sr-only">{open ? "Скрыть расписание на неделю" : "Показать расписание на неделю"}</span>
        <ChevronDown className={cn("size-5 shrink-0 text-[#6F675F] transition-transform", open && "rotate-180")} />
      </button>
      <div id={panelId} hidden={!open}>
        {children}
      </div>
    </div>
  );
}
