import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

test("class CTA always produces an actionable booking flow or visible error", () => {
  const page = read("./OfferPageView.tsx");
  assert.match(page, /if \(data\.classSlotBookingEnabled\) \{\s*setClassBookingOpen\(true\)/);
  assert.match(page, /if \(isClassOffer && direct && data\.classRequestEnabled\) \{\s*setClassRequestOpen\(true\)/);
  assert.match(page, /open=\{classRequestOpen\}/);
  assert.match(page, /toast\.error\("Организатор пока не подключил приём заявок/);
});

test("class request needs configured booking and becomes a trackable booking", () => {
  const modal = read("./ClassRequestModal.tsx");
  const service = read("../../server/services/booking/booking.service.ts");
  assert.match(modal, /fetch\("\/api\/public\/bookings"/);
  assert.match(modal, /publicationType: "OFFER"/);
  assert.match(modal, /<RequestSent/);
  assert.match(service, /if \(!offer\.bookingEnabled\) \{/);
  assert.match(read("../../lib/offer/offerPageData.ts"), /classWithoutBooking\) primaryLabel = moreLink \? "Подробнее"/);
  assert.match(read("../request/RequestSent.tsx"), /href="\/me\/bookings"/);
});
