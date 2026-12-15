import type { CaptureEntry } from "./captureDraft.schema";
import { escapeHtml } from "@/server/notifications/template-render-core";

/** Format only validated data; model text is never interpreted as markup.
 * Minsk is the same timezone used by the existing Capture preview.
 * The displayed range is the actual range of proposed entries, not a guessed week.
 */
const timeZone = "Europe/Minsk";
const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
const heading = new Intl.DateTimeFormat("ru-BY", { timeZone, weekday: "long", day: "numeric", month: "long" });
const fullDate = new Intl.DateTimeFormat("ru-BY", { timeZone, day: "numeric", month: "long", year: "numeric" });
const monthYear = new Intl.DateTimeFormat("ru-BY", { timeZone, month: "numeric", year: "numeric" });
const time = new Intl.DateTimeFormat("ru-BY", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const dayNumber = new Intl.DateTimeFormat("ru-BY", { timeZone, day: "numeric" });

function capitalize(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function asOneLine(value: string) {
  return escapeHtml(value.replace(/\s+/gu, " ").trim());
}

export function canRenderSchedule(entries: readonly CaptureEntry[]): boolean {
  return entries.length > 1 && entries.every(entry =>
    entry.entryType !== "TASK" && entry.startsAt.value !== null && Number.isFinite(Date.parse(entry.startsAt.value)));
}

/** Returns null for oversized cards. Never omit an entry to fit a message. */
export function renderScheduleHtml(
  entries: readonly CaptureEntry[],
  target: string | null,
  childNames: ReadonlyMap<string, string>,
  flags: { incomplete: boolean; duplicate: boolean; exactDuplicates?: ReadonlySet<number> },
): string | null {
  const ordered = entries.map((entry, index) => ({ entry, index }))
    .sort((a, b) => Date.parse(a.entry.startsAt.value!) - Date.parse(b.entry.startsAt.value!));
  const first = new Date(ordered[0]!.entry.startsAt.value!);
  const last = new Date(ordered[ordered.length - 1]!.entry.startsAt.value!);
  const range = dayKey.format(first) === dayKey.format(last) ? fullDate.format(first)
    : monthYear.format(first) === monthYear.format(last) ? dayNumber.format(first) + "–" + fullDate.format(last)
    : fullDate.format(first) + " — " + fullDate.format(last);
  const lines = [
    "<b>Расписание" + (target ? " · " + asOneLine(target) : "") + "</b>",
    escapeHtml(range),
  ];
  let previousDay = "";
  let inferred = false;
  for (const { entry, index } of ordered) {
    const start = new Date(entry.startsAt.value!);
    const key = dayKey.format(start);
    if (key !== previousDay) {
      lines.push("", "<b>" + escapeHtml(capitalize(heading.format(start))) + "</b>");
      previousDay = key;
    }
    const startInferred = entry.startsAt.state === "inferred";
    const placeInferred = entry.location.state === "inferred" && Boolean(entry.location.value);
    const childInferred = entry.child.state === "inferred" && Boolean(entry.child.childId);
    inferred ||= startInferred || placeInferred || childInferred;
    const label = entry.title.value.trim() || (entry.entryType === "ACTIVITY" ? "Занятие" : "Событие");
    lines.push("<b>" + escapeHtml(time.format(start)) + "</b>" + (startInferred ? " *" : "") + " — " + asOneLine(label));
    if (entry.location.value) lines.push(asOneLine(entry.location.value) + (placeInferred ? " *" : ""));
    const childName = entry.child.childId ? childNames.get(entry.child.childId) : undefined;
    if (childName && (!target || target !== childName || childInferred)) lines.push("Для кого: " + asOneLine(childName) + (childInferred ? " *" : ""));
    if (entry.arriveAt.value) lines.push("Прибыть: " + escapeHtml(fullDate.format(new Date(entry.arriveAt.value))) + ", " + escapeHtml(time.format(new Date(entry.arriveAt.value))));
    if (entry.endsAt.value) lines.push("Окончание: " + escapeHtml(fullDate.format(new Date(entry.endsAt.value))) + ", " + escapeHtml(time.format(new Date(entry.endsAt.value))));
    for (const requirement of entry.requirements) {
      lines.push("• " + asOneLine(requirement.text) + (requirement.dueAt ? " — до " + escapeHtml(fullDate.format(new Date(requirement.dueAt))) + (requirement.dueHasTime ? ", " + escapeHtml(time.format(new Date(requirement.dueAt))) : "") : ""));
    }
    if (entry.notes?.trim()) lines.push("<i>" + asOneLine(entry.notes) + "</i>");
    if (flags.exactDuplicates?.has(index)) lines.push("<i>Точный повтор — не добавлю повторно.</i>");
  }
  if (inferred) lines.push("", "* Данные определены из контекста — проверьте.");
  if (flags.incomplete) lines.push("", "<b>Не включено</b>", "События, для которых пока нет необходимых даты или времени.");
  if (flags.duplicate) lines.push("", "<b>Внимание:</b> проверьте похожие записи. Точные повторы пропускаются, остальные могут отличаться.");
  if (!target) lines.push("", "Для кого: выберите перед добавлением.");
  const skipped = flags.exactDuplicates?.size ?? 0;
  if (skipped) lines.push("", "Повторов пропущу: " + skipped);
  lines.push("", "<b>Готово к добавлению: " + (ordered.length - skipped) + "</b>");
  const html = lines.join("\n");
  // A conservative raw UTF-16 bound also keeps the decoded Telegram text
  // below its 4096-character limit. No truncation or hidden records.
  return html.length <= 3900 ? html : null;
}
