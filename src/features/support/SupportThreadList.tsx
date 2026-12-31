"use client";

import { useState } from "react";
import { FilterButton, filterChipClass, FilterSheet } from "@/components/shared/ListFilter";
import { INVOICE_SUBJECT } from "@/lib/billing/invoice";
import { cn } from "@/lib/utils";
import { supportDay, type SupportThreadItem } from "./SupportConversation";

/** Список обращений — один для кабинета бизнеса и админки: фильтры и одинаковые карточки. */
const FILTERS = [
  { id: "all", label: "Все", match: () => true },
  { id: "open", label: "Открытые", match: (t: SupportThreadItem) => t.status !== "CLOSED" },
  { id: "invoice", label: "Счета", match: (t: SupportThreadItem) => t.subject.startsWith(INVOICE_SUBJECT) },
  { id: "closed", label: "Закрытые", match: (t: SupportThreadItem) => t.status === "CLOSED" },
];

export const SUPPORT_TONE: Record<SupportThreadItem["status"], string> = {
  NEW: "bg-[#FFF1EA] text-[#9A3F1A]",
  IN_PROGRESS: "bg-[#E6F4EA] text-[#1E7A46]",
  CLOSED: "bg-[#EFEDE9] text-[#6F675F]",
};

/** Цвет статуса точкой — тот же, что у значка на карточке. */
export const SUPPORT_DOT: Record<SupportThreadItem["status"], string> = { NEW: "bg-[#9A3F1A]", IN_PROGRESS: "bg-[#1E7A46]", CLOSED: "bg-[#6F675F]" };

export const supportStatus = (status: SupportThreadItem["status"], viewer: "BUSINESS" | "STAFF") =>
  ({ NEW: viewer === "STAFF" ? "Новое" : "Отправлено", IN_PROGRESS: "В работе", CLOSED: "Закрыто" })[status];

/** Отбор спрятан в круглую кнопку у заголовка: обращений мало, чипы на экране не нужны. */
export function useSupportFilter(dotClassName: string) {
  const [filter, setFilter] = useState("all");
  const [open, setOpen] = useState(false);
  const control = (
    <>
      <FilterButton label="Фильтр обращений" active={filter !== "all"} onClick={() => setOpen(true)} dotClassName={dotClassName} />
      <FilterSheet open={open} onOpenChange={setOpen}>
        <div role="group" aria-label="Фильтр обращений" className="flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => { setFilter(f.id); setOpen(false); }} className={filterChipClass(filter === f.id)}>
              {f.label}
            </button>
          ))}
        </div>
      </FilterSheet>
    </>
  );
  return { control, match: FILTERS.find((f) => f.id === filter)!.match };
}

export function SupportThreadList({ threads, match, viewer, selected, onSelect, onMore }: {
  threads: SupportThreadItem[];
  match: (t: SupportThreadItem) => boolean;
  viewer: "BUSINESS" | "STAFF";
  selected?: string | null;
  onSelect: (id: string) => void;
  onMore?: () => void;
}) {
  const shown = threads.filter(match).sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));

  return (
    <div className="space-y-3">
      {!shown.length ? <p className="py-6 text-center text-sm text-[#6F675F]">Таких обращений нет</p> : null}
      <ul className="space-y-2">
        {shown.map((t) => (
          <li key={t.id}>
            <button type="button" onClick={() => onSelect(t.id)} aria-current={selected === t.id || undefined}
              className={cn("block w-full rounded-2xl border bg-white p-4 text-left outline-none focus-visible:ring-2 focus-visible:ring-current",
                selected === t.id ? "border-[#141210]" : "border-[#ECE6DD]")}>
              <span className="flex items-center justify-between gap-3">
                <span className={cn("rounded-full px-2.5 py-0.5 text-xs", SUPPORT_TONE[t.status])}>{supportStatus(t.status, viewer)}</span>
                <span className="shrink-0 text-xs text-[#6F675F]">{supportDay(t.lastMessageAt)}</span>
              </span>
              <span className="mt-2 line-clamp-2 break-words text-sm font-semibold leading-snug text-[#141210]">
                {viewer === "STAFF" ? t.business.name : t.subject}
              </span>
              {viewer === "STAFF" ? <span className="mt-1 line-clamp-2 break-words text-xs leading-normal text-[#6F675F]">{t.subject}</span> : null}
            </button>
          </li>
        ))}
      </ul>
      {onMore ? <button type="button" className="min-h-11 w-full text-sm font-semibold" onClick={onMore}>Показать ещё</button> : null}
    </div>
  );
}
