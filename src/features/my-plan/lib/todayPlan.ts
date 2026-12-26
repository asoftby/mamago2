import { getLocalDateKey } from "@/lib/date/localDateKey";
import { DEFAULT_TZ } from "@/server/geo/geoConstants";

/** Дело на сегодня с временем начала, которое ещё не наступило. */
export type TodayEntry = { id: string; startsAt: number; time: string; title: string; cover: string | null };

type PlanRow = {
  id: string;
  title?: string | null;
  startsAt?: string | null;
  effectiveStartsAt?: string | null;
  coverImageUrl?: string | null;
  activity?: { title?: string | null; coverImageUrl?: string | null } | null;
  offer?: { title?: string | null; coverImage?: string | null } | null;
};

/**
 * Из записей дня: `entries` — предстоящие со временем (по порядку),
 * `untimed` — сколько записей без времени.
 */
export function todayPlan(rows: PlanRow[], now = Date.now()): { entries: TodayEntry[]; untimed: number } {
  let untimed = 0;
  const entries: TodayEntry[] = [];
  for (const row of rows) {
    const iso = row.effectiveStartsAt ?? row.startsAt;
    if (!iso) {
      untimed += 1;
      continue;
    }
    const startsAt = Date.parse(iso);
    if (!(startsAt > now) || getLocalDateKey(new Date(startsAt)) !== getLocalDateKey(new Date(now))) continue;
    entries.push({
      id: row.id,
      startsAt,
      time: new Intl.DateTimeFormat("ru-RU", { timeZone: DEFAULT_TZ, hour: "2-digit", minute: "2-digit" }).format(startsAt),
      title: row.title || row.activity?.title || row.offer?.title || "Дело",
      cover: row.coverImageUrl || row.activity?.coverImageUrl || row.offer?.coverImage || null,
    });
  }
  return { entries: entries.sort((a, b) => a.startsAt - b.startsAt), untimed };
}
