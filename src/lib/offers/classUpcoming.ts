/**
 * Ближайшие занятия группы по правилам расписания. Одна функция для страницы, окна записи
 * и серверной проверки заявки.
 */
import { addDaysLocal, getLocalDateKey } from "@/lib/date/localDateKey";
import { getZonedDateTimeParts } from "@/lib/formatters/date";

export interface ClassSlot {
  /** «2027-01-05». */
  date: string;
  /** «17:00». */
  time: string;
}

export interface ClassSlotRule {
  /** 1 — понедельник, 7 — воскресенье. */
  weekday: number;
  startMinutes: number;
  validFrom: Date | null;
  validTo: Date | null;
}

export const CLASS_SLOTS_LIMIT = 6;
const HORIZON_DAYS = 60;

const clock = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

const isoWeekday = (dateKey: string) => new Date(`${dateKey}T00:00:00.000Z`).getUTCDay() || 7;

export function upcomingClassSlots(
  rules: readonly ClassSlotRule[],
  closedDates: ReadonlySet<string>,
  now: Date,
): ClassSlot[] {
  const today = getLocalDateKey(now);
  const parts = getZonedDateTimeParts(now);
  const nowMinutes = parts ? parts.hour * 60 + parts.minute : 0;
  const slots: ClassSlot[] = [];
  for (let offset = 0; offset < HORIZON_DAYS && slots.length < CLASS_SLOTS_LIMIT; offset += 1) {
    const date = addDaysLocal(today, offset);
    if (closedDates.has(date)) continue;
    const weekday = isoWeekday(date);
    const starts = rules
      .filter((rule) => rule.weekday === weekday &&
        (!rule.validFrom || rule.validFrom.toISOString().slice(0, 10) <= date) &&
        (!rule.validTo || rule.validTo.toISOString().slice(0, 10) >= date))
      .map((rule) => rule.startMinutes)
      .filter((start) => offset > 0 || start > nowMinutes);
    for (const start of [...new Set(starts)].sort((a, b) => a - b)) slots.push({ date, time: clock(start) });
  }
  return slots.slice(0, CLASS_SLOTS_LIMIT);
}
