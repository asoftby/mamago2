import { ALL_DAYS, DAY_SHORT_LABELS } from "@/components/openingHours/openingHours.types";
import { calendarDayDisplay, calendarWeekDate } from "@/domain/opening-hours/calendarWindows";
import { formatDateInTimezone } from "./openingHours.utils";
import { getOpeningStatus } from "./openingHours.service";
import type { OpeningHoursWithRelations } from "./openingHours.types";

/**
 * Текст для публичной карточки места: текущий статус + недельное расписание (если есть).
 */
export function buildPublicWorkingHoursText(
  openingHours: OpeningHoursWithRelations,
  now: Date = new Date(),
): string {
  const status = getOpeningStatus(openingHours, now);
  const { mode, note, rules } = openingHours;

  if (mode === "ALWAYS_OPEN") {
    return status.message;
  }

  if (mode === "BY_APPOINTMENT") {
    const parts = [status.message];
    if (note?.trim()) parts.push(note.trim());
    return parts.join("\n");
  }

  if (mode === "TEMPORARILY_CLOSED") {
    return note?.trim() || status.message;
  }

  if (mode !== "WEEKLY" || !rules?.length && !openingHours.exceptions.length) {
    return status.message;
  }

  const lines: string[] = [status.message, ""];

  const today = formatDateInTimezone(now, openingHours.timezone);
  for (const day of ALL_DAYS) {
    const display = calendarDayDisplay(openingHours, calendarWeekDate(today, day));
    const label = DAY_SHORT_LABELS[day];
    const text = !display.isOpen ? "выходной" : display.allDay ? "круглосуточно" :
      display.intervals.map(i => `${i.startTime}–${i.endTime}`).join(", ");
    lines.push(`${label}: ${text}`);
  }

  if (note?.trim()) {
    lines.push("");
    lines.push(note.trim());
  }

  return lines.join("\n").trim();
}
