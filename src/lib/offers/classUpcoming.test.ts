import assert from "node:assert/strict";
import test from "node:test";
import { classGroupFitsAge } from "./classChildFit";
import { classSlotDayLabel, classSlotStart } from "./classSlotLabel";
import { upcomingClassSlots } from "./classUpcoming";

const rule = (weekday: number, startMinutes: number, validFrom: Date | null = null, validTo: Date | null = null) =>
  ({ weekday, startMinutes, validFrom, validTo });
// Вторник, 29 декабря 2026, 18:00 по Минску.
const now = new Date("2026-12-29T15:00:00.000Z");

test("берёт ближайшие дни по расписанию и пропускает уже начавшееся сегодня", () => {
  const slots = upcomingClassSlots([rule(2, 17 * 60), rule(4, 17 * 60)], new Set(), now);
  assert.deepEqual(slots.slice(0, 3), [
    { date: "2026-12-31", time: "17:00" },
    { date: "2027-01-05", time: "17:00" },
    { date: "2027-01-07", time: "17:00" },
  ]);
  assert.equal(slots.length, 6);
});

test("занятие позже сегодня остаётся в списке", () => {
  assert.deepEqual(upcomingClassSlots([rule(2, 19 * 60)], new Set(), now)[0], { date: "2026-12-29", time: "19:00" });
});

test("закрытые даты и период курса учитываются", () => {
  const rules = [rule(4, 600, new Date("2027-01-01T00:00:00Z"), new Date("2027-01-21T00:00:00Z"))];
  assert.deepEqual(upcomingClassSlots(rules, new Set(["2027-01-07"]), now).map((slot) => slot.date),
    ["2027-01-14", "2027-01-21"]);
});

test("подписи дня и начало по минскому времени", () => {
  assert.equal(classSlotDayLabel("2027-01-05"), "Вт, 5 янв");
  assert.equal(classSlotStart({ date: "2027-01-05", time: "17:00" }), "2027-01-05T17:00:00+03:00");
});

test("группа подходит ребёнку по границам возраста включительно", () => {
  assert.equal(classGroupFitsAge({ ageGroups: ["5-7"] }, 7), true);
  assert.equal(classGroupFitsAge({ ageGroups: ["5-7"] }, 8), false);
  assert.equal(classGroupFitsAge({ ageGroups: [] }, 6), false);
});
