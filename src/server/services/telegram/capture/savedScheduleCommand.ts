import { getLocalDateKey, localWallClockToUtc } from "@/lib/date/localDateKey";

const TZ = "Europe/Minsk";
export const SAVED_SCHEDULE_RULE = "CAPTURE_SAVED_SCHEDULE_MUTATION";
export const SAVED_SCHEDULE_TTL_MS = 10 * 60_000;
export const SAVED_SCHEDULE_HELP = "Для сохранённой записи укажите точное название, дату и время. Формат:\nПеренеси «Хоккей» с ДД.ММ.ГГГГ 17:00 на ДД.ММ.ГГГГ 18:00\nОтмени «Хоккей» ДД.ММ.ГГГГ 17:00";

export type SavedScheduleCommand =
  | { kind: "move"; title: string; from: Date; to: Date }
  | { kind: "cancel"; title: string; from: Date };

/** Quoted exact title distinguishes saved changes from edits to an unsaved draft. */
export function isSavedScheduleCommand(text: string): boolean {
  return /^(?:перенеси|отмени)\s+[«"]/iu.test(text.trim());
}
function parseInstant(day: string, time: string): Date | null {
  const date = /^\d{2}\.\d{2}\.\d{4}$/u.test(day) ? day.split(".").reverse().join("-") : day;
  if (!/^20\d{2}-\d{2}-\d{2}$/u.test(date) || !/^(?:[01]\d|2[0-3]):[0-5]\d$/u.test(time)) return null;
  const utc = new Date(date + "T00:00:00Z");
  if (Number.isNaN(utc.getTime()) || utc.toISOString().slice(0, 10) !== date) return null;
  const instant = localWallClockToUtc(date, time, TZ);
  return getLocalDateKey(instant, TZ) === date ? instant : null;
}

export function parseSavedScheduleCommand(text: string): SavedScheduleCommand | null {
  const normalized = text.trim();
  if (normalized.length > 500 || /[\r\n]/u.test(normalized)) return null;
  const match = /^(перенеси|отмени)\s+(?:«([^»«]+)»|"([^"]+)")\s+(.+)$/iu.exec(normalized);
  if (!match) return null;
  const title = (match[2] ?? match[3] ?? "").trim();
  if (!title || title.length > 160) return null;
  const rest = match[4]!;
  if (match[1]!.toLowerCase() === "перенеси") {
    const dates = /^с\s+(\S+)\s+(\d{2}:\d{2})\s+на\s+(\S+)\s+(\d{2}:\d{2})[.!]?$/iu.exec(rest);
    if (!dates) return null;
    const from = parseInstant(dates[1]!, dates[2]!);
    const to = parseInstant(dates[3]!, dates[4]!);
    return from && to && to.getTime() !== from.getTime() ? { kind: "move", title, from, to } : null;
  }
  const date = /^(\S+)\s+(\d{2}:\d{2})[.!]?$/u.exec(rest);
  if (!date) return null;
  const from = parseInstant(date[1]!, date[2]!);
  return from ? { kind: "cancel", title, from } : null;
}
