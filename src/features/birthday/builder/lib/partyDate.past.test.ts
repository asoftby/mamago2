import assert from "node:assert/strict";
import { test } from "node:test";
import { calendarKeyIsPast, dropPastRange, minskCalendarToday } from "./partyDate";

// 18 Dec 2026 09:00 Minsk (UTC+3) = 06:00 UTC.
const now = new Date("2026-12-18T06:00:00Z");

test("the Minsk day, not the browser day, decides what is past", () => {
  assert.deepEqual(minskCalendarToday(now), { y: 2026, m: 11, d: 18 });
  // 21:30 UTC on the 17th is already the 18th in Minsk.
  assert.deepEqual(minskCalendarToday(new Date("2026-12-17T21:30:00Z")), { y: 2026, m: 11, d: 18 });
});

test("1–2 December is past on 18 December; today and later are not", () => {
  assert.equal(calendarKeyIsPast("2026-11-1", now), true);
  assert.equal(calendarKeyIsPast("2026-11-17", now), true);
  assert.equal(calendarKeyIsPast("2026-11-18", now), false);
  assert.equal(calendarKeyIsPast("2026-0-5", now), true, "next January means year 2026 here, still past");
  assert.equal(calendarKeyIsPast("2027-0-5", now), false);
  assert.equal(calendarKeyIsPast(null, now), false);
  assert.equal(calendarKeyIsPast("junk", now), true);
});

test("a saved range in the past is dropped, a valid one stays", () => {
  const stale = { dateRangeFrom: "2026-11-1", dateRangeTo: "2026-11-2", other: 1 };
  assert.deepEqual(dropPastRange(stale, now), { dateRangeFrom: null, dateRangeTo: null, other: 1 });
  const fresh = { dateRangeFrom: "2026-11-19", dateRangeTo: "2026-11-20" };
  assert.equal(dropPastRange(fresh, now), fresh);
});
