import { extractScheduleOccurrences } from "./materializeScheduleSessions";
import { normalizeSessionTicketUrl } from "./sessionTicketUrl";
import { isLocalDateString } from "./expandScheduleItemDates";

function record(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
}

function items(schedule: unknown): Record<string, unknown>[] {
  const raw = record(schedule).scheduleItems;
  return Array.isArray(raw) ? raw.map(record) : [];
}

function validOptionalUrl(raw: unknown): boolean {
  return raw === undefined || raw === null || (typeof raw === "string" && !raw.trim()) ||
    normalizeSessionTicketUrl(raw) !== undefined;
}

export function hasManagedSessionTicketLinks(schedule: unknown): boolean {
  return items(schedule).some((item) => item.buyUrl !== undefined || item.buyUrlOverrides !== undefined);
}

/** A missing common URL is allowed only if every materialized session has a URL. */
export function hasCompleteSessionTicketLinks(schedule: unknown): boolean {
  if (!items(schedule).some((item) => normalizeSessionTicketUrl(item.buyUrl) || (Array.isArray(item.buyUrlOverrides) && item.buyUrlOverrides.length > 0))) return false;
  const occurrences = extractScheduleOccurrences(schedule);
  return occurrences.length > 0 && occurrences.every((item) => Boolean(normalizeSessionTicketUrl(item.buyUrl)));
}

/** Shared wizard and server submit validation. Draft typing remains permissive. */
export function collectSessionTicketLinkErrors(schedule: unknown): string[] {
  const errors: string[] = [];
  if (!hasManagedSessionTicketLinks(schedule)) return errors;
  const byInstant = new Map<string, string | null | undefined>();
  const root = record(schedule);
  for (const item of items(schedule)) {
    // Match canonical materialization, including legacy recurrence defaults.
    const occurrences = extractScheduleOccurrences({ ...root, dates: [], scheduleItems: [item],
      participationMode: undefined, timeSlots: undefined });
    for (const o of occurrences) {
      const key = `${o.date}|${o.startTime}`;
      const previous = byInstant.get(key);
      if (byInstant.has(key) && previous !== o.buyUrl && (previous !== undefined || o.buyUrl !== undefined)) {
        errors.push("У сеансов с одинаковым началом разные ссылки. Укажите разное время сеансов.");
      }
      byInstant.set(key, o.buyUrl);
    }
    if (!validOptionalUrl(item.buyUrl)) errors.push("Укажите корректную ссылку на билет (http:// или https://)");
    if (item.buyUrlOverrides === undefined) continue;
    if (!Array.isArray(item.buyUrlOverrides)) {
      errors.push("Некорректные ссылки на отдельные даты");
      continue;
    }
    if (item.buyUrlOverrides.length === 0) continue;
    const dates = new Set(occurrences.map((o) => o.date));
    const seen = new Set<string>();
    for (const raw of item.buyUrlOverrides) {
      const override = record(raw);
      if (!isLocalDateString(override.date) || !dates.has(override.date) || seen.has(override.date)) {
        errors.push("Выберите отдельную дату из расписания без повторов");
      } else {
        seen.add(override.date);
      }
      if (override.buyUrl === undefined || !validOptionalUrl(override.buyUrl)) errors.push("Укажите корректную ссылку на билет для отдельной даты");
    }
  }
  return [...new Set(errors)];
}
