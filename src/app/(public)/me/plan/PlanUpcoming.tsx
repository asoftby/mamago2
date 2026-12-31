"use client";

import React, { useEffect, useState } from "react";
import { resolveRouteHref } from "@/components/shared/LocationBlock";
import { PLAN_STATUS_GROUPS, PLAN_STATUS_TONE, planStatusOf, type PlanStatus } from "@/features/my-plan/lib/planStatus";
import { addDays, dayOfMonth, monthGenitive, todayKey, weekdayFull } from "@/lib/date/dateKey";
import type { SerializedPlanItem } from "./PlanPageClient";

/** Предел чтения календаря — 42 дня (FAMILY_CALENDAR_MAX_RANGE_DAYS). */
const UPCOMING_DAYS = 41;

/** Ближайшие записи начиная с сегодня. Перечитываются, когда меняется кэш недель. */
export function useUpcomingItems(revision: unknown): SerializedPlanItem[] | null {
  const [items, setItems] = useState<SerializedPlanItem[] | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const from = todayKey();
    fetch(`/api/plan/calendar?from=${from}&to=${addDays(from, UPCOMING_DAYS)}`, { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        const payload = (await response.json()) as { items?: SerializedPlanItem[] };
        if (response.ok && payload.items) setItems(payload.items);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [revision]);
  return items;
}

const startOf = (item: SerializedPlanItem) => item.effectiveStartsAt ?? item.startsAt;
const titleOf = (item: SerializedPlanItem) => item.activity?.title ?? item.title ?? "Без названия";
const addressOf = (item: SerializedPlanItem) => item.activity?.venueAddress || item.locationText || "";

export function sortUpcoming(items: SerializedPlanItem[]): SerializedPlanItem[] {
  return [...items].sort((a, b) => a.date.localeCompare(b.date) || (startOf(a) ?? "9").localeCompare(startOf(b) ?? "9"));
}

function whenLabel(item: SerializedPlanItem): string {
  const today = todayKey();
  const day = item.date === today ? "сегодня"
    : item.date === addDays(today, 1) ? "завтра"
    : `${weekdayFull(item.date)}, ${dayOfMonth(item.date)} ${monthGenitive(item.date)}`;
  const start = startOf(item);
  return start ? `${day}, ${new Date(start).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}` : day;
}

/** «Дальше»: первая запись, которая ещё не прошла. `items` уже отсортированы. */
export function PlanNextCard({ items, onOpen }: { items: SerializedPlanItem[]; onOpen: (date: string) => void }) {
  const now = new Date().toISOString();
  const next = items.find((item) => item.date > todayKey() || (startOf(item) ?? now) >= now);
  if (!next) return null;
  const route = addressOf(next) ? resolveRouteHref({ address: addressOf(next) }) : undefined;
  return (
    <div className="flex items-center gap-3 rounded-[22px] bg-[#FFE8DC] py-3.5 pr-3.5 pl-[18px]">
      <button type="button" onClick={() => onOpen(next.date)} className="flex min-w-0 flex-1 flex-col gap-0.5 text-left">
        <span className="text-sm font-medium text-[#A84A22]">Дальше: {whenLabel(next)}</span>
        <span className="text-[17px] font-semibold leading-tight text-[#141210]">{titleOf(next)}</span>
      </button>
      {route ? (
        <a href={route} target="_blank" rel="noopener noreferrer" className="flex h-11 shrink-0 items-center rounded-full bg-white px-4 text-[15px] font-semibold text-[#141210]">
          Маршрут
        </a>
      ) : null}
    </div>
  );
}

/** «По статусу»: три счётчика и список по группам. Действия — в дне, куда ведёт строка. */
export function PlanStatusView({ items, onOpen }: { items: SerializedPlanItem[]; onOpen: (date: string) => void }) {
  const [picked, setPicked] = useState<PlanStatus | null>(null);
  const groups = PLAN_STATUS_GROUPS.map((group) => ({ ...group, rows: items.filter((item) => planStatusOf(item) === group.key) }));
  // Выбранная группа могла опустеть после изменения — тогда показываем всё.
  const active = groups.some((group) => group.key === picked && group.rows.length > 0) ? picked : null;

  return (
    <div>
      <div className="mb-6 grid grid-cols-3 gap-2">
        {groups.filter((group) => group.tile).map((group) => (
          <button
            key={group.key}
            type="button"
            aria-pressed={active === group.key}
            disabled={group.rows.length === 0}
            onClick={() => setPicked(active === group.key ? null : group.key)}
            className="flex h-[72px] flex-col justify-center gap-0.5 rounded-[18px] px-2.5 text-left aria-pressed:ring-2 aria-pressed:ring-current disabled:opacity-50"
            style={{ background: PLAN_STATUS_TONE[group.key].bg, color: PLAN_STATUS_TONE[group.key].fg }}
          >
            <span className="text-2xl font-semibold leading-none">{group.rows.length}</span>
            <span className="whitespace-nowrap text-[clamp(10px,3.2vw,12px)] font-semibold">{group.tile}</span>
          </button>
        ))}
      </div>

      {items.length === 0 ? (
        <p className="text-center text-[13.5px] font-medium text-[#5C544B]">В ближайшие шесть недель пока пусто.</p>
      ) : null}

      {groups.filter((group) => group.rows.length > 0 && (!active || active === group.key)).map((group) => (
        <section key={group.key} className="mb-5">
          <h2 className="t-section mb-1 text-[#141210]">{group.title}</h2>
          {group.rows.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onOpen(item.date)}
              className="flex w-full gap-3 border-b border-black/10 py-3 text-left"
            >
              <span aria-hidden className="w-1 shrink-0 rounded-full" style={{ background: PLAN_STATUS_TONE[group.key].fg }} />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-sm text-[#5C544B]">{whenLabel(item)}</span>
                <span className="text-[17px] font-semibold leading-snug text-[#141210]">{titleOf(item)}</span>
                {addressOf(item) ? <span className="text-[15px] leading-snug text-[#5C544B]">{addressOf(item)}</span> : null}
                {item.reminderEnabled ? <span className="text-sm text-[#5C544B]">Напомним заранее</span> : null}
              </span>
            </button>
          ))}
        </section>
      ))}
    </div>
  );
}
