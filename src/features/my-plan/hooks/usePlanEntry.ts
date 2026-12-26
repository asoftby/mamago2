"use client";

import { useSyncExternalStore } from "react";
import { todayPlan, type TodayEntry } from "@/features/my-plan/lib/todayPlan";
import { getLocalDateKey } from "@/lib/date/localDateKey";
import { GUEST_PLAN_EVENT, readGuestPlan } from "@/lib/my-plan/guestPlan";
import { MY_PLAN_REFETCH_DATE_EVENT } from "@/lib/my-plan/myPlanOpenIntent";
import { MY_PLAN_CHANGED_EVENT } from "@/lib/my-plan/planEvents";

type State = { entries: TodayEntry[]; untimed: number };

/** Один запрос и одно состояние на всех: вкладка, кнопка в шапке, колокольчик, уведомления. */
const EMPTY: State = { entries: [], untimed: 0 };
const EVENTS = [MY_PLAN_REFETCH_DATE_EVENT, MY_PLAN_CHANGED_EVENT, GUEST_PLAN_EVENT, "publication-save-changed"];
const listeners = new Set<() => void>();
let state = EMPTY;
let rows: Parameters<typeof todayPlan>[0] = [];
let guestCount = 0;
let request = 0;
let timer: ReturnType<typeof setInterval> | undefined;

/** Прошедшее по времени уходит само, без нового запроса. */
function refresh() {
  const next = todayPlan(rows);
  next.untimed += guestCount;
  if (JSON.stringify(next) === JSON.stringify(state)) return;
  state = next;
  listeners.forEach((listener) => listener());
}

function load() {
  const current = ++request;
  void fetch(`/api/save/plan/day?date=${getLocalDateKey()}`, { credentials: "include" })
    .then((r) => (r.ok ? r.json() : null))
    .then((json) => {
      if (current !== request) return;
      // Без входа ответа нет — считаем записи этого браузера (у них нет времени).
      const today = getLocalDateKey();
      rows = Array.isArray(json?.items) ? json.items : [];
      guestCount = json ? 0 : readGuestPlan().filter((e) => e.date === today).length;
      refresh();
    })
    .catch(() => {});
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    EVENTS.forEach((name) => window.addEventListener(name, load));
    timer = setInterval(refresh, 30_000);
    load();
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    EVENTS.forEach((name) => window.removeEventListener(name, load));
    clearInterval(timer);
  };
}

/** «Мой план» в нижнем баре и шапке: время ближайшего дела на сегодня вместо названия. */
export function usePlanEntry() {
  const { entries, untimed } = useSyncExternalStore(subscribe, () => state, () => EMPTY);
  const next = entries[0];
  return {
    today: entries,
    next,
    text: next ? `Сегодня ${next.time}` : "Мой план",
    /** Точка остаётся только для дел на сегодня без времени. */
    dot: !next && untimed > 0,
    label: next ? `Мой план, сегодня в ${next.time}: ${next.title}` : "Мой план",
  };
}
