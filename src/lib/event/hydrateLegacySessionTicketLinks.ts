import { localWallClockToUtc } from "@/lib/date/localDateKey";
import { extractScheduleOccurrences } from "./materializeScheduleSessions";
import { normalizeSessionTicketUrl } from "./sessionTicketUrl";
import type { EventScheduleItem } from "@/components/admin/event-schedule/types";

type StoredSession = { startsAt: Date | string; source?: string | null; buyUrl?: string | null; withdrawnAt?: Date | string | null };

/**
 * Earlier manual takeover preserved buyUrl in ActivitySession without seeding
 * the editor JSON. Expose those exact instants without turning one imported
 * ticket URL into a recurring series-wide URL.
 */
export function hydrateLegacySessionTicketLinks(
  items: EventScheduleItem[],
  sessions?: readonly StoredSession[],
): EventScheduleItem[] {
  const links = new Map<number, string>();
  for (const row of sessions ?? []) {
    if (row.source != null || row.withdrawnAt) continue;
    const url = normalizeSessionTicketUrl(row.buyUrl);
    if (url) links.set(new Date(row.startsAt).getTime(), url);
  }
  if (!links.size) return items;
  return items.map((item) => {
    if (item.buyUrl !== undefined || item.buyUrlOverrides !== undefined) return item;
    const occurrences = extractScheduleOccurrences({ scheduleItems: [item] });
    const matches = occurrences.flatMap((o) => {
      const buyUrl = links.get(localWallClockToUtc(o.date, o.startTime).getTime());
      return buyUrl ? [{ date: o.date, buyUrl }] : [];
    });
    if (!matches.length) return item;
    if (occurrences.length === 1 && !item.recurringEnabled && !item.dateEnd) return { ...item, buyUrl: matches[0].buyUrl };
    return { ...item, buyUrl: null, buyUrlOverrides: matches };
  });
}
