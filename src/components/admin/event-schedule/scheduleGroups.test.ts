import assert from "node:assert/strict";
import { test } from "node:test";

import { extractScheduleOccurrences } from "@/lib/event/materializeScheduleSessions";
import { groupScheduleItems, nextSessionTimes, updateScheduleGroup } from "./scheduleGroups";
import type { EventScheduleItem } from "./types";

function item(id: string, startTime: string, overrides: Partial<EventScheduleItem> = {}): EventScheduleItem {
  return {
    id, startTime, date: "2026-12-09", endTime: "20:00",
    isMultiDay: false, allDay: false, recurringEnabled: false,
    recurrenceInterval: 1, recurrenceUnit: "day", recurrenceUntil: null,
    ...overrides,
  };
}

test("group flat legacy sessions without mutating their data, IDs or order", () => {
  const a = item("a", "12:00", { title: "Утренний спектакль" });
  const b = item("b", "13:00", { date: "2026-12-10" });
  const c = item("c", "18:00");
  const source = [a, b, c];
  assert.deepEqual(groupScheduleItems(source), [[a, c], [b]]);
  assert.deepEqual(source, [a, b, c]);
});

test("incompatible repeat rules, undated items and windows stay separate", () => {
  const a = item("a", "12:00");
  const b = item("b", "13:00", { recurringEnabled: true, recurrenceUntil: "2026-12-12" });
  const c = item("c", "15:00", { recurringEnabled: true, recurrenceUntil: "2026-12-12", recurrenceInterval: 2 });
  const d = item("d", "16:00", { allDay: true });
  const e = item("e", "17:00", { dateEnd: "2026-12-10", isMultiDay: true });
  const f = item("f", "18:00", { date: null });
  const g = item("g", "19:00", { date: null });
  assert.deepEqual(groupScheduleItems([a,b,c,d,e,f,g]), [[a],[b],[c],[d],[e],[f],[g]]);
});

test("change date and enable repeat for the whole group only", () => {
  const a = item("a", "12:00", { recurrenceInterval: 2, recurrenceUnit: "week", title: "А" });
  const b = item("b", "15:00", { title: "Б" });
  const c = item("c", "18:00", { date: "2026-12-10" });
  const source = [a, c, b];
  const next = updateScheduleGroup(source, groupScheduleItems(source)[0], {
    date: "2026-12-11", recurringEnabled: true, recurrenceUntil: "2026-12-31",
  });
  assert.equal(next[1], c);
  for (const [actual, original] of [[next[0], a], [next[2], b]]) {
    assert.equal(actual.id, original.id);
    assert.equal(actual.title, original.title);
    assert.equal(actual.startTime, original.startTime);
    assert.equal(actual.endTime, original.endTime);
    assert.equal(actual.date, "2026-12-11");
    assert.equal(actual.recurringEnabled, true);
    assert.equal(actual.recurrenceInterval, 2);
    assert.equal(actual.recurrenceUnit, "week");
    assert.equal(actual.recurrenceUntil, "2026-12-31");
  }
  assert.equal(groupScheduleItems(next)[0].length, 2);
});

test("daily group repeat materializes 4 days × 3 times using existing engine", () => {
  const items = [item("a", "12:00"), item("b", "15:00"), item("c", "18:00")];
  const next = updateScheduleGroup(items, groupScheduleItems(items)[0], {
    recurringEnabled: true, recurrenceUnit: "day", recurrenceInterval: 1, recurrenceUntil: "2026-12-12",
  });
  const occurrences = extractScheduleOccurrences({ scheduleItems: next });
  assert.equal(occurrences.length, 12);
  assert.deepEqual(occurrences.filter((o) => o.date === "2026-12-12").map((o) => o.startTime), ["12:00", "15:00", "18:00"]);
});

test("new default time is distinct even when another rule uses the same date", () => {
  const a = item("a", "12:00", { endTime: "13:00" });
  const b = item("b", "13:00", { recurringEnabled: true, recurrenceUntil: "2026-12-12" });
  assert.deepEqual(nextSessionTimes([a,b], [a], 60), { startTime: "14:00", endTime: "15:00" });
  assert.equal(nextSessionTimes([a], [{...a, date: null}], 60), null);
  assert.equal(nextSessionTimes([a], [{...a, allDay: true}], 60), null);
  assert.equal(nextSessionTimes([a], [{...a, isMultiDay: true}], 60), null);
});

test("switching all-day back to timed applies duration only to that item", () => {
  const allDay = item("day", "10:00", { allDay: true, endTime: "18:00" });
  const timed = item("timed", "15:00", { endTime: "16:15" });
  const source = [allDay, timed];
  const next = updateScheduleGroup(source, groupScheduleItems(source)[0], { allDay: false }, 90);
  assert.deepEqual(next[0], { ...allDay, allDay: false, endTime: "11:30" });
  assert.equal(next[1], timed);
  assert.equal(source[0].endTime, "18:00");
});

test("all-day toggle respects midnight and keeps end time when duration is unavailable", () => {
  const original = item("day", "23:30", { allDay: true, endTime: "18:00" });
  const next = updateScheduleGroup([original], [original], { allDay: false }, 90);
  assert.equal(next[0].endTime, "01:00");
  for (const duration of [undefined, 0, -1, NaN, 1.5, 1440]) {
    assert.equal(updateScheduleGroup([original], [original], { allDay: false }, duration)[0].endTime, "18:00");
  }
  const timed = item("timed", "10:00", { endTime: "12:45" });
  assert.equal(updateScheduleGroup([timed], [timed], { allDay: true }, 90)[0].endTime, "12:45");
  assert.equal(updateScheduleGroup([timed], [timed], { date: "2026-12-11" }, 90)[0].endTime, "12:45");
  const invalid = item("invalid", "", { allDay: true });
  assert.equal(updateScheduleGroup([invalid], [invalid], { allDay: false }, 90)[0].endTime, invalid.endTime);
});
