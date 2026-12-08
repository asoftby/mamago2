import type { EventScheduleItem, ScheduleGroupUpdates } from "./types";

/**
 * Group only compatible single-day timed schedule items. The persisted
 * scheduleItems array remains flat: import, recurrence and booking consumers
 * continue to receive their existing contract, including original item IDs.
 */
export function groupScheduleItems(items: readonly EventScheduleItem[]): EventScheduleItem[][] {
  const groups: EventScheduleItem[][] = [];
  const byKey = new Map<string, EventScheduleItem[]>();
  for (const item of items) {
    if (!item.date || item.isMultiDay || item.dateEnd || item.allDay) {
      groups.push([item]);
      continue;
    }
    const key = JSON.stringify([
      item.date,
      item.recurringEnabled,
      ...(item.recurringEnabled
        ? [item.recurrenceInterval, item.recurrenceUnit, item.recurrenceUntil]
        : []),
    ]);
    const existing = byKey.get(key);
    if (existing) {
      existing.push(item);
    } else {
      const group = [item];
      groups.push(group);
      byKey.set(key, group);
    }
  }
  return groups;
}

export function updateScheduleGroup(
  items: readonly EventScheduleItem[],
  group: readonly EventScheduleItem[],
  updates: ScheduleGroupUpdates,
  durationMinutes?: number,
): EventScheduleItem[] {
  const ids = new Set(group.map((item) => item.id));
  const shared: ScheduleGroupUpdates = { ...updates };
  // Previously non-recurring items may retain different inactive recurrence
  // settings. Enabling repeat must apply the first item's settings to all.
  if (updates.recurringEnabled === true && group[0]) {
    shared.recurrenceInterval = updates.recurrenceInterval ?? group[0].recurrenceInterval;
    shared.recurrenceUnit = updates.recurrenceUnit ?? group[0].recurrenceUnit;
    shared.recurrenceUntil = updates.recurrenceUntil === undefined
      ? group[0].recurrenceUntil
      : updates.recurrenceUntil;
  }
  return items.map((item) => {
    if (!ids.has(item.id)) return item;
    const next = { ...item, ...shared };
    // Only recalculate the item transitioning back to timed mode. The global
    // duration effect deliberately does not run on ordinary session edits.
    if (item.allDay && !next.allDay && typeof durationMinutes === "number" &&
      Number.isInteger(durationMinutes) && durationMinutes > 0 && durationMinutes < 1440) {
      const start = minutes(next.startTime);
      if (start !== null) next.endTime = clock(start + durationMinutes);
    }
    return next;
  });
}

function minutes(time: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

function clock(value: number): string {
  const normalized = ((value % 1440) + 1440) % 1440;
  return `${String(Math.floor(normalized / 60)).padStart(2, "0")}:${String(normalized % 60).padStart(2, "0")}`;
}

/** Choose a distinct editable time; never create a duplicate start by default. */
export function nextSessionTimes(
  items: readonly EventScheduleItem[],
  group: readonly EventScheduleItem[],
  durationMinutes?: number,
): Pick<EventScheduleItem, "startTime" | "endTime"> | null {
  const first = group[0];
  const last = group[group.length - 1];
  if (!first?.date || first.allDay || first.isMultiDay || first.dateEnd) return null;
  const occupied = new Set(items.filter((item) => item.date === first.date && !item.allDay)
    .map((item) => minutes(item.startTime)));
  const lastStart = minutes(last.startTime) ?? 600;
  const lastEnd = minutes(last.endTime);
  const previousDuration = lastEnd === null ? 60 : (lastEnd - lastStart + 1440) % 1440;
  const duration = durationMinutes && Number.isInteger(durationMinutes) && durationMinutes > 0 && durationMinutes < 1440
    ? durationMinutes : previousDuration || 60;
  const preferred = lastStart + duration;
  // Try the same minute of the hour first, then any unoccupied minute.
  for (let offset = 0; offset < 1440; offset += 60) {
    const start = (preferred + offset) % 1440;
    if (!occupied.has(start)) return { startTime: clock(start), endTime: clock(start + duration) };
  }
  for (let offset = 1; offset < 1440; offset++) {
    const start = (preferred + offset) % 1440;
    if (!occupied.has(start)) return { startTime: clock(start), endTime: clock(start + duration) };
  }
  return null;
}
