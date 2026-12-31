import assert from "node:assert/strict";
import test from "node:test";
import { parseCampDaySchedule } from "./campDaySchedule";

test("lines with time become timeline points", () => {
  assert.deepEqual(parseCampDaySchedule("<p>8.00 — Подъём</p><ul><li><p>09:00-09:30 Завтрак&nbsp;и сбор</p></li></ul>"), [
    { time: "08:00", title: "Подъём" },
    { time: "09:00", title: "Завтрак и сбор", sub: "до 09:30" },
  ]);
});

test("free text stays as written and nothing is invented", () => {
  assert.deepEqual(parseCampDaySchedule("Утром зарядка<br>1.5 часа на море"), [{ title: "Утром зарядка" }, { title: "1.5 часа на море" }]);
  assert.deepEqual(parseCampDaySchedule("<p></p>"), []);
  assert.deepEqual(parseCampDaySchedule(null), []);
});
