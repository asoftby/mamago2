import assert from "node:assert/strict";
import test from "node:test";
import { parseScheduleRead, scheduleWeek } from "./scheduleRead";

test("saved schedule read recognizes only explicit read commands", () => {
  assert.deepEqual(parseScheduleRead("Покажи расписание Стёпы на следующую неделю"), { child: "Стёпы", next: true });
  assert.deepEqual(parseScheduleRead("Покажи мой план на неделю"), { child: null, next: false });
  assert.equal(parseScheduleRead("Перенеси хоккей на следующую неделю"), null);
  assert.equal(parseScheduleRead("Покажи расписание Степана на неделю и удали пятницу"), null);
});
test("saved schedule week uses Minsk Monday boundaries", () => {
  assert.deepEqual(scheduleWeek(new Date("2026-12-13T21:30:00Z"), false), { from: "2026-12-14", to: "2026-12-20" });
  assert.deepEqual(scheduleWeek(new Date("2026-12-27T21:30:00Z"), true), { from: "2027-01-04", to: "2027-01-10" });
});
