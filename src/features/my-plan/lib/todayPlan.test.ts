import assert from "node:assert/strict";
import { todayPlan } from "./todayPlan";

const now = Date.parse("2026-12-23T08:00:00.000Z"); // 11:00 в Минске
const { entries, untimed } = todayPlan([
  { id: "late", title: "Бассейн", startsAt: "2026-12-23T15:00:00.000Z" },
  { id: "past", title: "Уже прошло", startsAt: "2026-12-23T07:00:00.000Z" },
  { id: "soon", activity: { title: "Щелкунчик", coverImageUrl: "/cover.jpg" }, effectiveStartsAt: "2026-12-23T09:30:00.000Z" },
  { id: "note", title: "Без времени" },
], now);

assert.deepEqual(entries.map((e) => [e.time, e.title]), [["12:30", "Щелкунчик"], ["18:00", "Бассейн"]]);
assert.equal(untimed, 1);
assert.deepEqual(entries.map((e) => e.cover), ["/cover.jpg", null]);
assert.deepEqual(todayPlan([], now), { entries: [], untimed: 0 });
console.log("todayPlan tests: OK");
