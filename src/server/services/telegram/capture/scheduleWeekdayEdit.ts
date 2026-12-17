import type { CaptureDraft } from "./captureDraft.schema";

type Result = { kind: "unsupported" | "invalid" } | { kind: "applied"; draft: CaptureDraft };
const days = ["воскресенье", "понедельник", "вторник", "среду", "четверг", "пятницу", "субботу"];
const weekday = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Minsk", weekday: "short" });
const dayIndex = (date: Date) => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(weekday.format(date));

/** Narrow, deterministic compound weekday edits. Never guess between sessions. */
export function applyScheduleWeekdayEdit(draft: CaptureDraft, instruction: string, now: Date): Result {
  if (draft.intent !== "CREATE" || draft.entries.length < 2) return { kind: "unsupported" };
  const clauses = instruction.trim().toLowerCase().replace(/[.!?]+$/u, "").split(/\s*[,;]\s*(?:а\s+)?|\s+и\s+/u);
  const pattern = new RegExp("^(?:(убери|отмени|удали)\\s+("+days.join("|")+")|(?:перенеси\\s+("+days.join("|")+")|("+days.join("|")+")\\s+перенеси)\\s+на\\s+(\\d{1,2})[:.](\\d{2}))$", "u");
  const parsed = clauses.map(clause => pattern.exec(clause));
  if (parsed.every(match => !match)) return { kind: "unsupported" };
  if (parsed.some(match => !match)) return { kind: "invalid" };
  const next = structuredClone(draft);
  const touched = new Set<number>();
  const removed = new Set<number>();
  for (const match of parsed) {
    if (!match) return { kind: "invalid" };
    const day = days.indexOf(match[2] ?? match[3] ?? match[4] ?? "");
    const indices = draft.entries.flatMap((entry, index) => entry.startsAt.value && dayIndex(new Date(entry.startsAt.value)) === day ? [index] : []);
    if (indices.length !== 1) return { kind: "invalid" };
    const index = indices[0]!;
    if (touched.has(index)) return { kind: "invalid" };
    touched.add(index);
    const entry = next.entries[index]!;
    const start = new Date(entry.startsAt.value!);
    if (start.getTime() <= now.getTime()) return { kind: "invalid" };
    if (match[1]) { removed.add(index); continue; }
    const hour = Number(match[5]), minute = Number(match[6]);
    if (hour > 23 || minute > 59) return { kind: "invalid" };
    // Minsk is UTC+03:00 for the supported contemporary schedule horizon.
    const local = new Date(start.getTime() + 3 * 3600000);
    local.setUTCHours(hour, minute, 0, 0);
    const moved = local.getTime() - 3 * 3600000;
    if (moved <= now.getTime()) return { kind: "invalid" };
    const delta = moved - start.getTime();
    entry.startsAt = { ...entry.startsAt, value: new Date(moved).toISOString(), state: "stated", basis: null };
    for (const field of [entry.arriveAt, entry.endsAt]) {
      if (field.value) field.value = new Date(new Date(field.value).getTime() + delta).toISOString();
    }
  }
  next.entries = next.entries.filter((_, index) => !removed.has(index));
  return next.entries.length ? { kind: "applied", draft: next } : { kind: "invalid" };
}
