// The range calendar persists YYYY-(zero-based month)-D keys, not ISO dates.
export function calendarDateKeyToIso(key: string | null): string | null {
  if (!key) return null;
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(key);
  if (!match) return null;
  const [, yearText, monthText, dayText] = match;
  const year = Number(yearText);
  const monthIndex = Number(monthText);
  const day = Number(dayText);
  const valid = new Date(Date.UTC(year, monthIndex, day));
  if (valid.getUTCFullYear() !== year || valid.getUTCMonth() !== monthIndex ||
      valid.getUTCDate() !== day) return null;
  return yearText + "-" + String(monthIndex + 1).padStart(2, "0") + "-" +
    String(day).padStart(2, "0");
}

function parseIsoDate(value: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month ||
      date.getUTCDate() !== day) return null;
  return { year, month, day };
}

/** Full months of age on the party date; null when either date is missing, invalid or before birth. */
export function ageMonthsOnDate(
  birthDateIso: string | null | undefined, partyDateIso: string | null | undefined,
): number | null {
  if (!birthDateIso || !partyDateIso) return null;
  const birth = parseIsoDate(birthDateIso);
  const party = parseIsoDate(partyDateIso);
  if (!birth || !party) return null;
  const fullMonths = (party.year - birth.year) * 12 + (party.month - birth.month) -
    Number(party.day < birth.day);
  return fullMonths < 0 ? null : fullMonths;
}

/** Full years on the party date within the API range (0–20), otherwise null. */
export function childAgeYearsOnDate(
  birthDateIso: string | null | undefined, partyDateIso: string | null | undefined,
): number | null {
  const months = ageMonthsOnDate(birthDateIso, partyDateIso);
  if (months == null) return null;
  const years = Math.floor(months / 12);
  return years <= 20 ? years : null;
}

const CLOCK_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Minutes between two "HH:MM" times of the same day; 0 when either is not a valid clock time. */
export function partyDurationMinutes(timeFrom: string, timeTo: string): number {
  if (!CLOCK_TIME.test(timeFrom) || !CLOCK_TIME.test(timeTo)) return 0;
  const minutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
  return minutes(timeTo) - minutes(timeFrom);
}

/** Calendar day in Minsk (zero-based month, like the range calendar keys). The server counts days the same way. */
export function minskCalendarToday(now: Date = new Date()): { y: number; m: number; d: number } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Minsk", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now);
  const part = (kind: string) => Number(parts.find(item => item.type === kind)?.value);
  return { y: part("year"), m: part("month") - 1, d: part("day") };
}

const dayNumber = (y: number, m: number, d: number) => Math.floor(Date.UTC(y, m, d) / 86_400_000);

/** True when the calendar key (YYYY-month0-D) is before today in Minsk; an unreadable key counts as past. */
export function calendarKeyIsPast(key: string | null, now: Date = new Date()): boolean {
  if (!key) return false;
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(key);
  if (!match) return true;
  const today = minskCalendarToday(now);
  return dayNumber(Number(match[1]), Number(match[2]), Number(match[3])) < dayNumber(today.y, today.m, today.d);
}

/** A saved range that starts in the past is dropped: the parent picks the dates again. */
export function dropPastRange<T extends { dateRangeFrom: string | null; dateRangeTo: string | null }>(
  quiz: T, now: Date = new Date(),
): T {
  return calendarKeyIsPast(quiz.dateRangeFrom, now) || calendarKeyIsPast(quiz.dateRangeTo, now)
    ? { ...quiz, dateRangeFrom: null, dateRangeTo: null } : quiz;
}

const SHORT_MONTHS = ["янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];

/** Выбранные даты календаря (месяц в ключе с нуля): «2 янв», «2–3 янв», «30 янв — 2 фев». */
export function formatPartyDates(from: string | null, to?: string | null): string | null {
  if (!from) return null;
  const [year, month, day] = from.split("-").map(Number);
  const first = `${day} ${SHORT_MONTHS[month]}`;
  if (!to || to === from) return first;
  const [toYear, toMonth, toDay] = to.split("-").map(Number);
  return year === toYear && month === toMonth
    ? `${day}–${toDay} ${SHORT_MONTHS[month]}`
    : `${first} — ${toDay} ${SHORT_MONTHS[toMonth]}`;
}
