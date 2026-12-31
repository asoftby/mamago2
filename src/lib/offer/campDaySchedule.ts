export type DayScheduleItem = { time?: string; title: string; sub?: string; accent?: boolean };

const ENTITIES: Record<string, string> = { nbsp: " ", amp: "&", quot: '"', lt: "<", gt: ">", laquo: "«", raquo: "»", mdash: "—", ndash: "–" };
const TIME = "([01]?\\d|2[0-3])[:.]([0-5]\\d)";
const LINE = new RegExp(`^${TIME}(?:\\s*[–—-]\\s*${TIME})?(?!\\d)\\s*[–—:·,|-]?\\s*(.*)$`);
const clock = (hours: string, minutes: string) => `${hours.padStart(2, "0")}:${minutes}`;

/** «Расписание дня» из визарда лагеря (rich text) → пункты ленты времени. Одна строка — один пункт. */
export function parseCampDaySchedule(html: string | null | undefined): DayScheduleItem[] {
  return (html ?? "")
    .replace(/<br\s*\/?>|<\/(p|li|h[1-6]|div)>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&([a-z]+);/gi, (match, name: string) => ENTITIES[name.toLowerCase()] ?? match)
    .split("\n")
    .flatMap((raw): DayScheduleItem[] => {
      const line = raw.replace(/\s+/g, " ").trim();
      if (!line) return [];
      const found = LINE.exec(line);
      const title = found?.[5]?.trim();
      if (!found || !title) return [{ title: line }];
      const [, hours, minutes, endHours, endMinutes] = found;
      return [{ time: clock(hours, minutes), title, ...(endHours ? { sub: `до ${clock(endHours, endMinutes)}` } : {}) }];
    });
}
