import { ageGroupsLabel } from "@/lib/offers/classTaxonomy";
import { namedTeachers, type ClassAudience, type Teacher } from "@/lib/offers/classDetailsFields";
import { dateKeyInZone, isoWeekday, localMinuteToUtc, shiftDateKey } from "@/server/offers/slotTime";

/** Расписание, группы, тарифы и преподаватели занятия — то, что бизнес заполнил в визарде. */
export interface ClassTariffInfo { id: string; title: string; price: string; unit: string; visitsCount: number | null; periodDays: number | null }
export interface ClassRule { weekday: number; startMinutes: number; from: string | null; to: string | null }
export interface ClassGroupInfo { id: string; title: string; age: string; schedule: string; rules: ClassRule[]; tariffs: ClassTariffInfo[] }
export interface ClassInfo {
  groups: ClassGroupInfo[];
  /** Разовые занятия по датам (ISO начала). */
  sessions: string[];
  closedDates: string[];
  durationMin: number | null;
  timezone: string;
  audience: ClassAudience;
  teachers: Teacher[];
}

type Source = {
  ageMaxMonths: number | null;
  details: unknown;
  classGroups?: Array<{
    id: string; title: string; ageGroups?: string[];
    tariffs: ClassTariffInfo[];
    rules: Array<{ weekday: number; startMinutes: number; validFrom: Date | null; validTo: Date | null }>;
  }>;
  offerBooking?: { durationMin?: number | null; timezone?: string | null; exceptions?: Array<{ date: Date }> } | null;
  sessions?: Array<{ startAt: Date }>;
};

const DAYS = ["пн", "вт", "ср", "чт", "пт", "сб", "вс"];
const ADULT_MONTHS = 18 * 12;
const day = (value: Date | null) => (value ? value.toISOString().slice(0, 10) : null);
export const clock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** «вт и чт, 17:00»; разное время по дням — «вт 17:00, сб 11:00». */
export function weeklyScheduleLabel(rules: ReadonlyArray<{ weekday: number; startMinutes: number }>): string {
  const sorted = [...rules].sort((a, b) => a.weekday - b.weekday || a.startMinutes - b.startMinutes);
  if (!sorted.length) return "";
  const times = new Set(sorted.map((rule) => rule.startMinutes));
  if (times.size > 1) return sorted.map((rule) => `${DAYS[rule.weekday - 1]} ${clock(rule.startMinutes)}`).join(", ");
  const names = [...new Set(sorted.map((rule) => DAYS[rule.weekday - 1]))];
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} и ${names.at(-1)}` : names[0];
  return `${list}, ${clock(sorted[0].startMinutes)}`;
}

export function buildClassInfo(offer: Source): ClassInfo {
  const details = (offer.details ?? {}) as { audience?: unknown; teachers?: unknown };
  return {
    groups: (offer.classGroups ?? []).map((group) => {
      const rules = group.rules.map((rule) => ({
        weekday: rule.weekday, startMinutes: rule.startMinutes, from: day(rule.validFrom), to: day(rule.validTo),
      }));
      return {
        id: group.id, title: group.title, age: ageGroupsLabel(group.ageGroups), rules, schedule: weeklyScheduleLabel(rules),
        tariffs: group.tariffs.map(({ id, title, price, unit, visitsCount, periodDays }) => ({ id, title, price, unit, visitsCount, periodDays })),
      };
    }),
    sessions: (offer.sessions ?? []).map((session) => session.startAt.toISOString()),
    closedDates: (offer.offerBooking?.exceptions ?? []).map((item) => item.date.toISOString().slice(0, 10)),
    durationMin: offer.offerBooking?.durationMin ?? null,
    timezone: offer.offerBooking?.timezone || "Europe/Minsk",
    // Не выбрано в визарде — по возрасту занятия.
    audience: details.audience === "ALL" || details.audience === "CHILDREN" ? details.audience
      : offer.ageMaxMonths != null && offer.ageMaxMonths < ADULT_MONTHS ? "CHILDREN" : "ALL",
    teachers: namedTeachers(details.teachers),
  };
}

/** Ближайшие начала занятия выбранной группы (или разовые даты), не раньше `now`. */
export function nextClassStarts(info: ClassInfo, groupId: string | null, now: Date, limit = 6): Date[] {
  const group = info.groups.find((item) => item.id === groupId);
  if (!group?.rules.length) {
    return info.sessions.map((iso) => new Date(iso)).filter((date) => date > now)
      .sort((a, b) => a.getTime() - b.getTime()).slice(0, limit);
  }
  const today = dateKeyInZone(now, info.timezone);
  const closed = new Set(info.closedDates);
  const starts: Date[] = [];
  // Год вперёд: курс может начаться не скоро.
  for (let offset = 0; offset < 366 && starts.length < limit; offset += 1) {
    const key = shiftDateKey(today, offset);
    if (closed.has(key)) continue;
    const weekday = isoWeekday(key);
    const minutes = [...new Set(group.rules
      .filter((rule) => rule.weekday === weekday && (!rule.from || key >= rule.from) && (!rule.to || key <= rule.to))
      .map((rule) => rule.startMinutes))].sort((a, b) => a - b);
    for (const value of minutes) {
      const start = localMinuteToUtc(key, value, info.timezone);
      if (start && start > now && starts.length < limit) starts.push(start);
    }
  }
  return starts;
}
