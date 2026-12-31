/** Напоминание возвращается после «Позже»: через 3 дня, потом через 7, дальше раз в 14. */
const STEPS_DAYS = [3, 7, 14];

export interface Snooze {
  count: number;
  until: number;
}

export function nextSnooze(previous: Snooze | null, now: number): Snooze {
  const count = (previous?.count ?? 0) + 1;
  return { count, until: now + STEPS_DAYS[Math.min(count, STEPS_DAYS.length) - 1] * 86_400_000 };
}

export function readSnooze(key: string): Snooze | null {
  try {
    return JSON.parse(window.localStorage.getItem(key) ?? "null") as Snooze | null;
  } catch {
    return null;
  }
}

export function writeSnooze(key: string, value: Snooze) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Хранилище закрыто: карточка просто скроется до перезагрузки.
  }
}
