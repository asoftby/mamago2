import { getLocalDateKey } from "@/lib/date/localDateKey";
import { requestPlanRefetchForDate } from "@/lib/my-plan/myPlanOpenIntent";

/**
 * План гостя: живёт только в этом браузере и после входа переносится в аккаунт.
 * Единственное место, которое читает и пишет эти данные.
 */
export const GUEST_PLAN_KEY = "mamago:guestPlan";
export const GUEST_PLAN_EVENT = "guest-plan-changed";
export const GUEST_PLAN_LIMIT = 50;

export type GuestPlanEntry = { activityId: string; date: string; timeSlotId: string | null };

/** Только сегодняшние и будущие записи: прошедшие гостю не показываем и не переносим. */
export function readGuestPlan(today = getLocalDateKey()): GuestPlanEntry[] {
  try {
    const raw = JSON.parse(localStorage.getItem(GUEST_PLAN_KEY) ?? "[]") as GuestPlanEntry[];
    return Array.isArray(raw) ? raw.filter((e) => e?.activityId && e.date >= today) : [];
  } catch {
    return [];
  }
}

function write(entries: GuestPlanEntry[]): boolean {
  try {
    localStorage.setItem(GUEST_PLAN_KEY, JSON.stringify(entries));
    window.dispatchEvent(new Event(GUEST_PLAN_EVENT));
    return true;
  } catch {
    return false;
  }
}

/** Одно событие — одна запись: повторное добавление переносит на новую дату. `false` — не сохранилось. */
export function addToGuestPlan(entry: GuestPlanEntry): boolean {
  const others = readGuestPlan().filter((e) => e.activityId !== entry.activityId);
  if (others.length >= GUEST_PLAN_LIMIT) return false;
  return write([...others, entry]);
}

export function removeFromGuestPlan(activityId: string): boolean {
  return write(readGuestPlan().filter((e) => e.activityId !== activityId));
}

export function guestPlanEntry(activityId: string): GuestPlanEntry | null {
  return readGuestPlan().find((e) => e.activityId === activityId) ?? null;
}

async function transfer(): Promise<void> {
  for (const entry of readGuestPlan()) {
    let response: Response;
    try {
      response = await fetch("/api/save/plan", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ activityId: entry.activityId, date: entry.date, activitySessionId: entry.timeSlotId, keepExisting: true }),
      });
    } catch {
      return;
    }
    // При сбое сервера или без входа оставляем на следующий раз; «события больше нет» — убираем.
    if (response.status === 401) return;
    // Сбой на одной записи не мешает перенести остальные.
    if (response.status >= 500) continue;
    removeFromGuestPlan(entry.activityId);
    if (response.ok) requestPlanRefetchForDate(entry.date);
  }
}

let running: Promise<void> | null = null;

/** После входа. Параллельные вызовы ждут один перенос. */
export function transferGuestPlan(): Promise<void> {
  running ??= transfer().finally(() => { running = null; });
  return running;
}
