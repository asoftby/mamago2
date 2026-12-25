/**
 * «Мои записи»: an event request without its own date shows the event's date.
 * Run: NODE_OPTIONS=--conditions=react-server npx tsx src/server/services/booking/parentBookingEventDate.test.ts
 */
import assert from "node:assert/strict";
import { type ParentBookingItem } from "./parentBookings.service";
import { bookingDateISO, whenLabel } from "@/app/(public)/me/bookings/components/bookingRecord";

const oct17 = "2026-10-17T07:00:00.000Z";
const dec12 = "2026-12-12T08:00:00.000Z";

const item = (patch: Partial<ParentBookingItem>) =>
  ({ requestedDate: null, campShiftDateFrom: null, eventDate: null, ...patch }) as ParentBookingItem;

assert.equal(bookingDateISO(item({ requestedDate: dec12, eventDate: oct17 })), dec12, "own date wins");
assert.equal(bookingDateISO(item({ eventDate: oct17 })), oct17);
assert.match(whenLabel(item({ eventDate: oct17, display: {} as ParentBookingItem["display"] })), /17 окт/);
assert.equal(whenLabel(item({ display: {} as ParentBookingItem["display"] })), "Дата по согласованию");

console.log("parentBookingEventDate: ok");
