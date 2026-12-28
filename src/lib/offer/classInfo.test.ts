import assert from "node:assert/strict";
import test from "node:test";
import { buildClassInfo, nextClassStarts, weeklyScheduleLabel } from "./classInfo";

const rule = (weekday: number, startMinutes: number) => ({ weekday, startMinutes, validFrom: null, validTo: null });

test("schedule label joins days that share one time", () => {
  assert.equal(weeklyScheduleLabel([rule(4, 1020), rule(2, 1020)]), "вт и чт, 17:00");
  assert.equal(weeklyScheduleLabel([rule(2, 1020), rule(6, 660)]), "вт 17:00, сб 11:00");
});

test("next starts follow the weekly rules in Minsk time and skip closed days", () => {
  const info = buildClassInfo({
    ageMaxMonths: 84, details: null,
    classGroups: [{ id: "g", title: "5–7 лет", tariffs: [], rules: [rule(2, 1020)] }],
    offerBooking: { exceptions: [{ date: new Date("2027-01-05") }] },
  });
  assert.equal(info.audience, "CHILDREN");
  // Понедельник 28.12.2026: вторники 29.12 и 12.01 (5 января закрыто).
  assert.deepEqual(nextClassStarts(info, "g", new Date("2026-12-28T09:00:00Z"), 2).map((d) => d.toISOString()),
    ["2026-12-29T14:00:00.000Z", "2027-01-12T14:00:00.000Z"]);
});
