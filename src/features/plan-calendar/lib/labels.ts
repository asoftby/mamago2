import {
  dayOfMonth,
  monthName,
  weekdayFull,
  monthGenitive,
  yearOf,
  pluralRu,
  type DateKey,
} from "@/lib/date/dateKey";

/** «ОКТЯБРЬ 2026» for a single day (month header). */
export function monthYearLabel(key: DateKey): string {
  return `${monthName(key).toUpperCase()} ${yearOf(key)}`;
}

/** «Четверг, 8 октября, сегодня, записей: 2» */
export function dayAriaLabel(key: DateKey, opts: { today: boolean; count: number }): string {
  const parts = [`${weekdayFull(key)}, ${dayOfMonth(key)} ${monthGenitive(key)}`];
  if (opts.today) parts.push("сегодня");
  parts.push(`записей: ${opts.count}`);
  return parts.join(", ");
}

export function recordsCountLabel(n: number): string {
  return `${n} ${pluralRu(n, ["запись", "записи", "записей"])}`;
}
