import { addDateKeyDays, weekdayFromDateKey, zonedDateKey } from "@/lib/stories/ranges";

export type AdminPeriod = "today" | "yesterday" | "lastWeek";

export const ADMIN_PERIODS: { value: AdminPeriod; label: string }[] = [
  { value: "today", label: "Сегодня" },
  { value: "yesterday", label: "Вчера" },
  { value: "lastWeek", label: "Прошлая неделя" },
];

/** Не `from`/`to`: их админка вырезает из адреса как фильтры афиши. */
export type AdminPeriodParams = { period?: unknown; since?: unknown; until?: unknown };

export type ResolvedAdminPeriod = { period: AdminPeriod | "custom"; from: string; to: string };

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isDay = (value: unknown): value is string =>
  typeof value === "string" && DAY.test(value) && !Number.isNaN(Date.parse(value)) &&
  new Date(value).toISOString().startsWith(value);

/** Период из адреса → минские дни `from`…`to` включительно. Мусор в адресе — «Сегодня». */
export function resolveAdminPeriod(
  params: AdminPeriodParams,
  now: Date,
  timeZone: string,
): ResolvedAdminPeriod {
  const today = zonedDateKey(now, timeZone);
  const { since, until } = params;
  if (isDay(since) && isDay(until) && since <= until && since <= today) {
    const to = until > today ? today : until;
    const floor = addDateKeyDays(to, -365);
    return { period: "custom", from: since < floor ? floor : since, to };
  }
  if (params.period === "yesterday") {
    const day = addDateKeyDays(today, -1);
    return { period: "yesterday", from: day, to: day };
  }
  if (params.period === "lastWeek") {
    // Прошлая календарная неделя, понедельник — воскресенье.
    const monday = addDateKeyDays(today, -((weekdayFromDateKey(today) + 6) % 7) - 7);
    return { period: "lastWeek", from: monday, to: addDateKeyDays(monday, 6) };
  }
  return { period: "today", from: today, to: today };
}

const dayText = (key: string, options: Intl.DateTimeFormatOptions) =>
  new Date(`${key}T00:00:00Z`).toLocaleDateString("ru-RU", { ...options, timeZone: "UTC" });

/** Выбранные даты словами: «29 декабря», «21–27 декабря», «28 декабря 2026 г. — 3 января 2027 г.». */
export function periodLabel(from: string, to: string): string {
  const full: Intl.DateTimeFormatOptions = { day: "numeric", month: "long" };
  if (from === to) return dayText(to, full);
  if (from.slice(0, 7) === to.slice(0, 7)) return `${Number(from.slice(8))}–${dayText(to, full)}`;
  const options = from.slice(0, 4) === to.slice(0, 4) ? full : { ...full, year: "numeric" as const };
  return `${dayText(from, options)} — ${dayText(to, options)}`;
}

/** Шаг графика, чтобы столбики помещались на телефоне: часы, дни или месяцы. */
export function chartStep(from: string, to: string): "hour" | "day" | "month" {
  if (from === to) return "hour";
  return (Date.parse(to) - Date.parse(from)) / 86_400_000 < 62 ? "day" : "month";
}
