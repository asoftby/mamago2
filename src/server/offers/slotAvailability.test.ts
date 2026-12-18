import assert from "node:assert/strict";
import { test } from "node:test";
import { BookingMode, ScheduleKind } from "@prisma/client";
import { calculateSlots, isResourceWindowAvailable, type SlotSnapshot } from "./slotAvailability";
import { localMinuteToUtc } from "./slotTime";

const now = new Date("2026-03-20T00:00:00.000Z");

function base(overrides: Partial<SlotSnapshot> = {}): SlotSnapshot {
  return {
    mode: BookingMode.USE_PUBLICATION_SLOTS,
    scheduleKind: ScheduleKind.RECURRING_SESSIONS,
    timezone: "Europe/Minsk",
    leadTimeHours: 0,
    horizonDays: 60,
    durationMin: 60,
    bufferMin: 0,
    capacity: 12,
    rules: [], closedDates: [], sessions: [], requests: [], openingHours: null, units: [],
    ...overrides,
  };
}

function slots(snapshot: SlotSnapshot, from: string, to: string, requestedSeats = 1) {
  return calculateSlots(snapshot, { from: new Date(from), to: new Date(to), requestedSeats }, now);
}

test("group seats count only confirmed and unexpired NEW holds", () => {
  const startAt = new Date("2026-03-23T07:00:00.000Z");
  const snapshot = base({
    scheduleKind: ScheduleKind.DATED_SESSIONS,
    sessions: [{ id: "s1", startAt, endAt: new Date("2026-03-23T08:00:00.000Z"), capacity: 3, isCancelled: false }],
    requests: [
      { offerSessionId: "s1", startsAt: null, seats: 1, status: "CONFIRMED", holdUntil: null },
      { offerSessionId: "s1", startsAt: null, seats: 1, status: "NEW", holdUntil: new Date("2026-03-20T01:00:00Z") },
      { offerSessionId: "s1", startsAt: null, seats: 1, status: "NEW", holdUntil: new Date("2026-03-19T23:00:00Z") },
    ],
  });
  const result = slots(snapshot, "2026-03-23T00:00:00Z", "2026-03-24T00:00:00Z");
  assert.equal(result.length, 1);
  assert.equal(result[0].remainingSeats, 1);
  assert.equal(slots(snapshot, "2026-03-23T00:00:00Z", "2026-03-24T00:00:00Z", 2).length, 0);
});

test("Warsaw spring gap is invalid and autumn repeated minute picks first occurrence", () => {
  assert.equal(localMinuteToUtc("2026-03-29", 150, "Europe/Warsaw"), null);
  assert.equal(localMinuteToUtc("2026-10-25", 150, "Europe/Warsaw")?.toISOString(), "2026-10-25T00:30:00.000Z");
  assert.equal(localMinuteToUtc("2026-03-29", 180, "Europe/Warsaw")?.toISOString(), "2026-03-29T01:00:00.000Z");
  assert.equal(localMinuteToUtc("2026-03-29", 150, "Europe/Minsk")?.toISOString(), "2026-03-28T23:30:00.000Z");
});

test("resource allocation uses half-open interval, buffers and expired holds", () => {
  const unit: SlotSnapshot["units"][number] = {
    id: "room", timezone: "Europe/Minsk", prepMinutes: 0, cleanupMinutes: 0, stepMinutes: 15, minDurationMinutes: null,
    rules: [{ weekday: 1, startMinutes: 600, endMinutes: 720 }], exceptions: [], blocks: [],
    allocations: [{
      blockStart: new Date("2026-03-23T07:00:00Z"), blockEnd: new Date("2026-03-23T08:00:00Z"),
      status: "CONFIRMED", expiresAt: null,
    }],
  };
  const snapshot = base({ scheduleKind: ScheduleKind.ON_REQUEST_WINDOWS, durationMin: 60, units: [unit] });
  const result = slots(snapshot, "2026-03-23T00:00:00Z", "2026-03-24T00:00:00Z");
  assert.deepEqual(result.map((slot) => slot.startsAt.toISOString()), ["2026-03-23T08:00:00.000Z"]);
  assert.equal(slots({ ...snapshot, bufferMin: 15 }, "2026-03-23T00:00:00Z", "2026-03-24T00:00:00Z").length, 1);
  unit.allocations[0] = { ...unit.allocations[0], status: "HELD", expiresAt: new Date("2026-03-19T00:00:00Z") };
  assert.equal(slots(snapshot, "2026-03-23T00:00:00Z", "2026-03-24T00:00:00Z").length, 5);
});

test("opening hours continue across midnight and honor closed exceptions", () => {
  const snapshot = base({
    scheduleKind: ScheduleKind.OPENING_HOURS,
    durationMin: 60,
    openingHours: {
      mode: "WEEKLY", timezone: "Europe/Minsk",
      rules: [{ dayOfWeek: "MON", isOpen: true, allDay: false, intervals: [{ startTime: "23:00", endTime: "02:00" }] }],
      exceptions: [],
    },
  });
  const result = slots(snapshot, "2026-03-23T00:00:00Z", "2026-03-25T00:00:00Z");
  assert.equal(result[0]?.startsAt.toISOString(), "2026-03-23T20:00:00.000Z");
  assert.equal(result.at(-1)?.startsAt.toISOString(), "2026-03-23T22:00:00.000Z");
  assert.equal(slots({ ...snapshot, closedDates: ["2026-03-24"] }, "2026-03-23T00:00:00Z", "2026-03-25T00:00:00Z").length, 4);
  assert.equal(slots({ ...snapshot, openingHours: {
    ...snapshot.openingHours!,
    exceptions: [{ date: "2026-03-24", isClosed: true, allDay: false, intervals: [] }],
  } }, "2026-03-23T00:00:00Z", "2026-03-25T00:00:00Z").length, 1);
});

test("opening-hours slots follow date exceptions over overnight carry, like the public status", () => {
  // Sunday 2026-03-22 18:00-02:00; Monday 2026-03-23 has a one-off exception.
  const withException = (
    exception: NonNullable<SlotSnapshot["openingHours"]>["exceptions"][number] | null,
    mode: "WEEKLY" | "ALWAYS_OPEN" = "WEEKLY",
  ) => slots(base({
    scheduleKind: ScheduleKind.OPENING_HOURS,
    openingHours: {
      mode, timezone: "Europe/Minsk",
      rules: [{ dayOfWeek: "SUN", isOpen: true, allDay: false, intervals: [{ startTime: "18:00", endTime: "02:00" }] }],
      exceptions: exception ? [exception] : [],
    },
  }), "2026-03-22T15:00:00Z", "2026-03-23T21:00:00Z").map((slot) => slot.startsAt.toISOString());
  const special = { date: "2026-03-23", isClosed: false, allDay: false, intervals: [{ startTime: "09:00", endTime: "12:00" }] };

  // Without an exception the last overnight start is Monday 01:00 Minsk.
  assert.equal(withException(null).at(-1), "2026-03-22T22:00:00.000Z");

  const result = withException(special);
  // Last Sunday start 23:00 ends at midnight; nothing until Monday 09:00.
  assert.deepEqual(result.filter((iso) => iso > "2026-03-22T20:00:00.000Z" && iso < "2026-03-23T06:00:00.000Z"), []);
  assert.ok(result.includes("2026-03-22T20:00:00.000Z"));
  assert.ok(result.includes("2026-03-23T06:00:00.000Z"));
  assert.equal(result.at(-1), "2026-03-23T08:00:00.000Z");

  const closed = withException({ date: "2026-03-23", isClosed: true, allDay: false, intervals: [] });
  assert.equal(closed.at(-1), "2026-03-22T20:00:00.000Z");

  const alwaysOpen = withException({ date: "2026-03-23", isClosed: true, allDay: false, intervals: [] }, "ALWAYS_OPEN");
  assert.equal(alwaysOpen.at(-1), "2026-03-22T20:00:00.000Z");
});

test("lead time and horizon clip the preview", () => {
  const snapshot = base({
    scheduleKind: ScheduleKind.DATED_SESSIONS,
    leadTimeHours: 48,
    horizonDays: 4,
    sessions: [
      { id: "too-soon", startAt: new Date("2026-03-21T07:00:00Z"), endAt: new Date("2026-03-21T08:00:00Z"), capacity: 1, isCancelled: false },
      { id: "allowed", startAt: new Date("2026-03-23T07:00:00Z"), endAt: new Date("2026-03-23T08:00:00Z"), capacity: 1, isCancelled: false },
      { id: "too-late", startAt: new Date("2026-03-25T07:00:00Z"), endAt: new Date("2026-03-25T08:00:00Z"), capacity: 1, isCancelled: false },
    ],
  });
  assert.deepEqual(slots(snapshot, "2026-03-20T00:00:00Z", "2026-03-27T00:00:00Z").map((slot) => slot.sessionId), ["allowed"]);
});


test("same resource occupied by another offer is unavailable, but a separate linked resource remains", () => {
  // The unit allocation snapshot is business-scoped and includes allocations
  // independently of the current offer. A second offer cannot reuse room A.
  const window = [{ weekday: 1, startMinutes: 600, endMinutes: 660 }];
  const makeUnit = (id: string): SlotSnapshot["units"][number] => ({
    id, timezone: "Europe/Minsk", prepMinutes: 0, cleanupMinutes: 0,
    stepMinutes: 30, minDurationMinutes: null, rules: window,
    exceptions: [], blocks: [], allocations: [],
  });
  const a = makeUnit("shared-room");
  const b = makeUnit("other-room");
  a.allocations.push({
    blockStart: new Date("2026-03-23T07:00:00Z"),
    blockEnd: new Date("2026-03-23T08:00:00Z"),
    status: "CONFIRMED", expiresAt: null,
  });
  const snapshot = base({
    scheduleKind: ScheduleKind.ON_REQUEST_WINDOWS, durationMin: 60, units: [a, b],
  });
  const result = slots(snapshot, "2026-03-23T07:00:00Z", "2026-03-23T09:00:00Z");
  assert.equal(result.length, 1);
  assert.deepEqual(result[0].unitIds, ["other-room"]);

  // Once the other room is blocked manually, no publicly bookable resource remains.
  b.blocks.push({
    blockStart: new Date("2026-03-23T07:15:00Z"),
    blockEnd: new Date("2026-03-23T07:45:00Z"),
  });
  assert.equal(slots(snapshot, "2026-03-23T07:00:00Z", "2026-03-23T09:00:00Z").length, 0);
});

test("held reservation remains occupied until TTL boundary, then may be previewed again", () => {
  const unit: SlotSnapshot["units"][number] = {
    id: "exclusive", timezone: "Europe/Minsk", prepMinutes: 0,
    cleanupMinutes: 0, stepMinutes: 30, minDurationMinutes: null,
    rules: [{ weekday: 1, startMinutes: 600, endMinutes: 660 }],
    exceptions: [], blocks: [],
    allocations: [{
      blockStart: new Date("2026-03-23T07:00:00Z"),
      blockEnd: new Date("2026-03-23T08:00:00Z"),
      status: "HELD", expiresAt: new Date(now.getTime() + 1),
    }],
  };
  const snapshot = base({
    scheduleKind: ScheduleKind.ON_REQUEST_WINDOWS, durationMin: 60, units: [unit],
  });
  const input = { from: new Date("2026-03-23T07:00:00Z"), to: new Date("2026-03-23T08:01:00Z") };
  assert.equal(calculateSlots(snapshot, input, now).length, 0);
  assert.equal(calculateSlots(snapshot, input, new Date(now.getTime() + 1)).length, 1);
});

test("extension duration checks the entire exclusive-unit interval and buffers", () => {
  const unit: SlotSnapshot["units"][number] = {
    id: "room-ext", timezone: "Europe/Minsk", stepMinutes: 15,
    prepMinutes: 0, cleanupMinutes: 0, minDurationMinutes: 60,
    rules: [{ weekday: 1, startMinutes: 600, endMinutes: 720 }],
    exceptions: [], blocks: [], allocations: [],
  };
  const snapshot = base({
    scheduleKind: ScheduleKind.ON_REQUEST_WINDOWS, durationMin: 60,
    maxExtensionHours: 1, extensionHourPriceByn: "25.00",
    extensionDiscountPercent: 10, units: [unit],
  });
  const from = new Date("2026-03-23T00:00:00Z"), to = new Date("2026-03-24T00:00:00Z");
  const regular = calculateSlots(snapshot, { from, to, requestedDurationMinutes: 60 }, now);
  const extended = calculateSlots(snapshot, { from, to, requestedDurationMinutes: 120 }, now);
  assert.equal(regular.length, 5);
  assert.equal(extended.length, 1);
  assert.equal(extended[0].startsAt.toISOString(), "2026-03-23T07:00:00.000Z");
  assert.equal(extended[0].endsAt.toISOString(), "2026-03-23T09:00:00.000Z");
  assert.equal(calculateSlots(snapshot, { from, to, requestedDurationMinutes: 90 }, now).length, 0);
  unit.blocks = [{ blockStart: new Date("2026-03-23T08:00:00Z"),
    blockEnd: new Date("2026-03-23T09:00:00Z") }];
  assert.equal(calculateSlots(snapshot, { from, to, requestedDurationMinutes: 120 }, now).length, 0);
  assert.ok(calculateSlots(snapshot, { from, to, requestedDurationMinutes: 60 }, now).length > 0);
});

test("explicit manual resource interval reuses weekly rules, buffers and manual blocks", () => {
  const unit: SlotSnapshot["units"][number] = {
    id: "solo-worker", timezone: "Europe/Minsk",
    prepMinutes: 15, cleanupMinutes: 15, stepMinutes: 30,
    minDurationMinutes: 30,
    rules: [{ weekday: 1, startMinutes: 600, endMinutes: 780 }],
    exceptions: [], blocks: [], allocations: [],
  };
  const start = new Date("2026-03-23T07:00:00.000Z"); // 10:00 Minsk
  const end = new Date("2026-03-23T08:30:00.000Z"); // 11:30 Minsk
  assert.equal(isResourceWindowAvailable(unit, start, end, now), true);
  assert.equal(isResourceWindowAvailable(unit, start, new Date(start.getTime() + 15 * 60_000), now), false);
  unit.blocks = [{
    blockStart: new Date("2026-03-23T08:40:00Z"), blockEnd: new Date("2026-03-23T09:00:00Z"),
  }];
  assert.equal(isResourceWindowAvailable(unit, start, end, now), false, "cleanup buffer overlaps");
  unit.blocks = [{
    blockStart: new Date("2026-03-23T08:45:00Z"), blockEnd: new Date("2026-03-23T09:00:00Z"),
  }];
  assert.equal(isResourceWindowAvailable(unit, start, end, now), true, "half-open boundary");
  unit.blocks = [];
  unit.exceptions = [{
    date: "2026-03-23", kind: "CLOSED", startMinutes: null, endMinutes: null,
  }];
  assert.equal(isResourceWindowAvailable(unit, start, end, now), false, "one-off closed Monday");
  unit.exceptions = [];
  unit.allocations = [{
    blockStart: new Date("2026-03-23T06:45:00Z"),
    blockEnd: new Date("2026-03-23T08:45:00Z"),
    status: "HELD", expiresAt: new Date(now.getTime() - 1),
  }];
  assert.equal(isResourceWindowAvailable(unit, start, end, now), true, "expired HELD is ignored by preview");
});

test("manual resource availability honors one-off open overrides and 24:00", () => {
  const unit: SlotSnapshot["units"][number] = {
    id: "midnight-room", timezone: "Europe/Minsk",
    prepMinutes: 0, cleanupMinutes: 0, stepMinutes: 30,
    minDurationMinutes: null,
    rules: [], exceptions: [{
      date: "2026-03-23", kind: "OPEN_OVERRIDE",
      startMinutes: 1200, endMinutes: 1440,
    }], blocks: [], allocations: [],
  };
  assert.equal(isResourceWindowAvailable(
    unit, new Date("2026-03-23T20:00:00Z"), new Date("2026-03-23T21:00:00Z"), now,
  ), true);
  assert.equal(isResourceWindowAvailable(
    unit, new Date("2026-03-23T20:00:00Z"), new Date("2026-03-23T21:01:00Z"), now,
  ), false);
});

test("business preview can inspect full group quotas while public slots stay filtered", () => {
  const startAt = new Date("2026-03-23T07:00:00Z");
  const endAt = new Date("2026-03-23T08:00:00Z");
  const snapshot = base({
    scheduleKind: "DATED_SESSIONS",
    sessions: [{ id: "quota-session", startAt, endAt, capacity: 1, isCancelled: false }],
    requests: [{ offerSessionId: "quota-session", startsAt: null, seats: 1, status: "CONFIRMED", holdUntil: null }],
  });
  const query = { from: startAt, to: endAt, requestedSeats: 1 };
  assert.deepEqual(calculateSlots(snapshot, query, now), []);
  const preview = calculateSlots(snapshot, query, now, { includeUnavailable: true });
  assert.equal(preview[0]?.capacity, 1);
  assert.equal(preview[0]?.occupiedSeats, 1);
  assert.equal(preview[0]?.remainingSeats, 0);
  snapshot.sessions[0].capacity = 0;
  assert.deepEqual(calculateSlots(snapshot, query, now), []);
  assert.equal(calculateSlots(snapshot, query, now, { includeUnavailable: true })[0]?.capacity, 0);
});

test("ordinary available public slots keep their existing payload", () => {
  const startAt = new Date("2026-03-23T07:00:00Z");
  const endAt = new Date("2026-03-23T08:00:00Z");
  const snapshot = base({
    scheduleKind: "DATED_SESSIONS",
    sessions: [{ id: "ordinary-session", startAt, endAt, capacity: 2, isCancelled: false }],
  });
  const result = calculateSlots(snapshot, { from: startAt, to: endAt }, now);
  assert.deepEqual(result, [{ startsAt: startAt, endsAt: endAt, remainingSeats: 2, sessionId: "ordinary-session", unitIds: [] }]);
});
