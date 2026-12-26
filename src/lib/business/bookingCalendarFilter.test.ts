import assert from "node:assert/strict";
import test from "node:test";
import type { BookingStatus } from "@prisma/client";
import { filterCalendarBookings, parseCalendarFilter } from "./bookingCalendarFilter";

const row = (id: string, status: BookingStatus, requestedDate: string | null) =>
  ({ id, status, requestedDate, createdAt: "2026-12-10T10:00:00Z" });
const rows = [
  row("new", "NEW", "2026-12-20"),
  row("rejected", "REJECTED", "2026-12-01"),
  row("cancelled", "CANCELLED", "2026-12-25"),
  row("expired", "EXPIRED", null),
];
const ids = (filter: Parameters<typeof filterCalendarBookings>[1], sort: "newest" | "oldest" = "newest") =>
  filterCalendarBookings(rows, filter, sort).map((item) => item.id);

test("closed and undated bookings stay reachable", () => {
  assert.deepEqual(ids("cancelled"), ["cancelled", "rejected"]);
  assert.deepEqual(ids("expired"), ["expired"]);
  assert.deepEqual(ids("undated"), ["expired"]);
});

test("sorting follows the visit date, then the day of the request", () => {
  assert.deepEqual(ids("all"), ["cancelled", "new", "expired", "rejected"]);
  assert.deepEqual(ids("all", "oldest"), ["rejected", "expired", "new", "cancelled"]);
});

test("old status links open the matching filter", () => {
  assert.equal(parseCalendarFilter("NEW"), "new");
  assert.equal(parseCalendarFilter("REJECTED"), "cancelled");
  assert.equal(parseCalendarFilter("cancelled"), "cancelled");
  assert.equal(parseCalendarFilter(null), "day");
  assert.equal(parseCalendarFilter("junk"), "day");
});
