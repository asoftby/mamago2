const WEEKDAY_ACCUSATIVE_RU = [
  "воскресенье",
  "понедельник",
  "вторник",
  "среду",
  "четверг",
  "пятницу",
  "субботу",
] as const;

/**
 * Formats a plan target date for copy that follows the preposition "на":
 * "на субботу, 26 сентября".
 *
 * Intl.DateTimeFormat returns Russian weekdays in nominative case
 * ("суббота"), so the weekday is inflected explicitly here.
 */
export function formatPlanTargetDateRu(iso: string): string {
  const date = new Date(`${iso}T12:00:00`);
  const weekday = WEEKDAY_ACCUSATIVE_RU[date.getDay()]!;
  const dayMonth = date.toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "long",
  });

  return `${weekday}, ${dayMonth}`;
}

/** Короткая дата для тостов и компактных подписей: "ср, 14". */
export function formatPlanTargetDateShortRu(iso: string): string {
  const date = new Date(`${iso}T12:00:00`);
  return date.toLocaleDateString("ru-RU", { weekday: "short", day: "numeric" });
}

/** Дата в уведомлении о плане: "сб, 26 декабря", с сеансом — "сб, 26 дек, 12:30". */
export function formatPlanToastDateRu(iso: string, time?: string): string {
  const date = new Date(`${iso}T12:00:00`);
  const day = date.toLocaleDateString("ru-RU", { weekday: "short", day: "numeric", month: time ? "short" : "long" });
  return time ? `${day.replace(/\.$/, "")}, ${time}` : day;
}
