import assert from "node:assert/strict";
import test from "node:test";
import { SharedOpeningHoursDataSchema, openingHoursFromRelational } from "./structuredOpeningHours";
import { validateOpeningHours } from "@/lib/openingHours/openingHoursValidator";
import { isTimeInInterval } from "@/server/services/openingHours/openingHours.utils";
import { getOpeningStatus } from "@/server/services/openingHours/openingHours.service";

const source = {
  mode: "WEEKLY" as const,
  timezone: "Europe/Minsk",
  note: "  Вход со двора ",
  rules: [
    { dayOfWeek: "TUE" as const, isOpen: true, allDay: true, intervals: [] },
    {
      dayOfWeek: "MON" as const,
      isOpen: true,
      allDay: false,
      intervals: [
        { startTime: "14:00", endTime: "18:00", sortOrder: 1 },
        { startTime: "09:00", endTime: "13:00", sortOrder: 0 },
      ],
    },
    { dayOfWeek: "WED" as const, isOpen: false, allDay: false, intervals: [] },
  ],
  exceptions: [
    { date: "2026-09-02", isClosed: false, allDay: true, intervals: [], note: null },
    { date: "2026-09-01", isClosed: true, allDay: false, intervals: [], note: " праздник " },
  ],
};

test("adapts relational rules, closed/all-day states, intervals and exceptions deterministically", () => {
  const value = openingHoursFromRelational(source);
  assert.deepEqual(value.rules.map((rule) => rule.dayOfWeek), ["MON", "TUE", "WED"]);
  assert.deepEqual(value.rules[0].intervals.map((item) => item.startTime), ["09:00", "14:00"]);
  assert.equal(value.rules[1].allDay, true);
  assert.equal(value.rules[2].isOpen, false);
  assert.deepEqual(value.exceptions.map((item) => item.date), ["2026-09-01", "2026-09-02"]);
  assert.equal(value.exceptions[0].isClosed, true);
  assert.equal(value.exceptions[0].note, "праздник");
});

test("feeds the existing open-now path without a Prisma-shaped snapshot", () => {
  const value = openingHoursFromRelational(source);
  const status = getOpeningStatus(value, new Date("2026-08-31T07:30:00.000Z"));
  assert.equal(status.isOpen, true);
  assert.equal(status.message, "Открыто до 13:00");
});

test("accepts runtime-supported timezones and rejects invalid identifiers", () => {
  for (const timezone of ["Europe/Minsk", "UTC"]) {
    const value = openingHoursFromRelational({ ...source, timezone });
    assert.doesNotThrow(() => getOpeningStatus(value, new Date("2026-08-31T07:30:00.000Z")));
  }
  assert.throws(() => openingHoursFromRelational({ ...source, timezone: "not/a-zone" }));
});

test("validates real calendar exception dates including leap years", () => {
  const withDate = (date: string) => openingHoursFromRelational({
    ...source,
    exceptions: [{ date, isClosed: true, allDay: false, intervals: [], note: null }],
  });
  assert.doesNotThrow(() => withDate("2026-02-28"));
  assert.throws(() => withDate("2026-02-29"));
  assert.doesNotThrow(() => withDate("2028-02-29"));
  assert.throws(() => withDate("2026-02-31"));
  assert.throws(() => withDate("2026-13-01"));
});

test("survives JSON serialization", () => {
  const value = openingHoursFromRelational(source);
  assert.deepEqual(SharedOpeningHoursDataSchema.parse(JSON.parse(JSON.stringify(value))), value);
});

test("accepts overnight ranges and rejects malformed or equal times", () => {
  const value = openingHoursFromRelational(source);
  assert.doesNotThrow(() => SharedOpeningHoursDataSchema.parse({
    ...value,
    rules: [{ dayOfWeek: "FRI", isOpen: true, allDay: false, intervals: [{ startTime: "20:00", endTime: "02:00" }] }],
  }));
  assert.throws(() => SharedOpeningHoursDataSchema.parse({
    ...value,
    rules: [{ dayOfWeek: "FRI", isOpen: true, allDay: false, intervals: [{ startTime: "9:00", endTime: "18:00" }] }],
  }));
});

test("status detail: closes at / opens later today / opens tomorrow", () => {
  const value = openingHoursFromRelational(source);
  // Пн 10:30 по Минску — открыто, закрытие в 13:00
  assert.equal(getOpeningStatus(value, new Date("2026-08-31T07:30:00.000Z")).statusDetail, "закроется в 13:00");
  // Пн 13:30 по Минску — перерыв, откроется в 14:00
  assert.equal(getOpeningStatus(value, new Date("2026-08-31T10:30:00.000Z")).statusDetail, "откроется в 14:00");
  // Вс 15:00 по Минску — выходной, откроется завтра в 09:00
  assert.equal(getOpeningStatus(value, new Date("2026-08-30T12:00:00.000Z")).statusDetail, "откроется завтра в 09:00");
});

test("short status for the place card: «до …» when open, «с …» when closed", () => {
  const value = openingHoursFromRelational(source);
  assert.equal(getOpeningStatus(value, new Date("2026-08-31T07:30:00.000Z")).statusShort, "до 13:00");
  assert.equal(getOpeningStatus(value, new Date("2026-08-31T10:30:00.000Z")).statusShort, "с 14:00");
  assert.equal(getOpeningStatus(value, new Date("2026-08-30T12:00:00.000Z")).statusShort, "с 09:00");
});

test("overnight Sunday to Monday, midnight boundary, and date overrides", () => {
  const overnight = SharedOpeningHoursDataSchema.parse({
    mode: "WEEKLY", timezone: "Europe/Minsk",
    rules: [{ dayOfWeek: "SUN", isOpen: true, allDay: false, intervals: [{ startTime: "18:00", endTime: "02:00" }] }],
    exceptions: [],
  });
  const status = (iso: string, value = overnight) => getOpeningStatus(value, new Date(iso));
  assert.equal(status("2026-08-30T00:00:00Z").isOpen, false);
  assert.equal(status("2026-08-30T19:00:00Z").statusShort, "до 02:00");
  assert.equal(status("2026-08-30T22:00:00Z").statusShort, "до 02:00");
  assert.equal(status("2026-08-30T23:00:00Z").isOpen, false);
  const closed = { ...overnight, exceptions: [{ date: "2026-08-31", isClosed: true, allDay: false, intervals: [] }] };
  assert.equal(status("2026-08-30T19:00:00Z", closed).statusShort, "до 00:00");
  assert.equal(status("2026-08-30T22:00:00Z", closed).isOpen, false);
  const midnight = { ...overnight, rules: [{ ...overnight.rules[0], intervals: [{ startTime: "10:00", endTime: "00:00" }] }] };
  assert.equal(SharedOpeningHoursDataSchema.safeParse(midnight).success, true);
  assert.equal(status("2026-08-30T20:59:00Z", midnight).statusShort, "до 00:00");
  assert.equal(status("2026-08-30T21:00:00Z", midnight).isOpen, false);
  assert.equal(SharedOpeningHoursDataSchema.safeParse({ ...midnight, rules: [{ ...midnight.rules[0], intervals: [{ startTime: "10:00", endTime: "10:00" }] }] }).success, false);
  const special = SharedOpeningHoursDataSchema.parse({ ...overnight, rules: [], exceptions: [{ date: "2026-08-30", isClosed: false, allDay: false, intervals: [{ startTime: "20:00", endTime: "03:00" }] }] });
  assert.equal(status("2026-08-30T22:00:00Z", special).statusShort, "до 03:00");
  assert.equal(status("2026-08-31T00:00:00Z", special).isOpen, false);
});

test("Place validator accepts overnight and rejects equal or overlapping intervals", () => {
  const withIntervals = (intervals: Array<{ startTime: string; endTime: string }>) =>
    validateOpeningHours({ mode: "WEEKLY", timezone: "Europe/Minsk", rules: [
      { dayOfWeek: "FRI", isOpen: true, allDay: false, intervals },
    ] }).valid;
  assert.equal(withIntervals([{ startTime: "18:00", endTime: "02:00" }]), true);
  assert.equal(withIntervals([{ startTime: "10:00", endTime: "00:00" }]), true);
  assert.equal(withIntervals([{ startTime: "10:00", endTime: "10:00" }]), false);
  assert.equal(withIntervals([{ startTime: "18:00", endTime: "02:00" }, { startTime: "22:00", endTime: "03:00" }]), false);
});

test("open date exception overrides overnight carry and keeps its own hours", () => {
  const value = SharedOpeningHoursDataSchema.parse({
    mode: "WEEKLY", timezone: "Europe/Minsk",
    rules: [{ dayOfWeek: "SUN", isOpen: true, allDay: false, intervals: [{ startTime: "18:00", endTime: "02:00" }] }],
    exceptions: [{ date: "2026-08-31", isClosed: false, allDay: false, intervals: [{ startTime: "09:00", endTime: "12:00" }] }],
  });
  assert.equal(getOpeningStatus(value, new Date("2026-08-30T19:00:00Z")).statusShort, "до 00:00");
  assert.equal(getOpeningStatus(value, new Date("2026-08-30T22:00:00Z")).isOpen, false);
  assert.equal(getOpeningStatus(value, new Date("2026-08-31T07:00:00Z")).statusShort, "до 12:00");
  const allDay = { ...value, exceptions: [{ date: "2026-08-31", isClosed: false, allDay: true, intervals: [] }] };
  assert.equal(getOpeningStatus(allDay, new Date("2026-08-31T20:59:00Z")).statusShort, "круглосуточно");
});

test("shared schema rejects overlapping hours in rules and exceptions", () => {
  const value = openingHoursFromRelational(source);
  const intervals = [{ startTime: "18:00", endTime: "02:00" }, { startTime: "22:00", endTime: "03:00" }];
  assert.equal(SharedOpeningHoursDataSchema.safeParse({ ...value, rules: [{ dayOfWeek: "MON", isOpen: true, allDay: false, intervals }] }).success, false);
  assert.equal(SharedOpeningHoursDataSchema.safeParse({ ...value, exceptions: [{ date: "2026-08-31", isClosed: false, allDay: false, intervals }] }).success, false);
});

test("interval helper handles midnight and exclusive closing boundary", () => {
  assert.equal(isTimeInInterval("01:00", "18:00", "02:00"), true);
  assert.equal(isTimeInInterval("02:00", "18:00", "02:00"), false);
  assert.equal(isTimeInInterval("23:59", "00:00", "24:00"), true);
  assert.equal(isTimeInInterval("00:00", "10:00", "00:00"), false);
});
