/**
 * «Мои записи»: an event request without its own date shows the event's date.
 * Run: NODE_OPTIONS=--conditions=react-server npx tsx src/server/services/booking/parentBookingEventDate.test.ts
 */
import assert from "node:assert/strict";
import { pickEventDate, type ParentBookingItem } from "./parentBookings.service";
import { bookingDateISO, dateBlock, undatedLabel } from "@/app/(public)/me/bookings/components/bookingRecord";

const created = "2026-11-06T20:20:00.000Z";
const oct17 = "2026-10-17T07:00:00.000Z";
const dec12 = "2026-12-12T08:00:00.000Z";
const dec19 = "2026-12-19T08:00:00.000Z";

assert.equal(pickEventDate([], created), null, "no sessions: no date");
assert.equal(pickEventDate([oct17], created), oct17, "only a past session: that session");
assert.equal(pickEventDate([dec19, oct17, dec12], created), dec12, "first session after the request");
assert.equal(pickEventDate([oct17, "2026-10-01T07:00:00.000Z"], created), oct17, "all before: the last one");

const item = (patch: Partial<ParentBookingItem>) =>
  ({ requestedDate: null, campShiftDateFrom: null, eventDate: null, ...patch }) as ParentBookingItem;

assert.equal(bookingDateISO(item({ requestedDate: dec12, eventDate: oct17 })), dec12, "own date wins");
assert.equal(bookingDateISO(item({ eventDate: oct17 })), oct17);
assert.equal(dateBlock(bookingDateISO(item({ eventDate: oct17 }))).month, "окт");
assert.equal(undatedLabel(item({ eventDate: oct17 })), null);
assert.equal(undatedLabel(item({})), "Дата по согласованию");

console.log("parentBookingEventDate: ok");
