import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

test("class CTA always produces an actionable booking flow or visible error", () => {
  const page = read("./OfferPageView.tsx");
  assert.match(page, /if \(data\.classSlotBookingEnabled\) \{\s*setClassBookingOpen\(true\)/);
  assert.match(page, /if \(takesClassRequests\) \{\s*setClassFormOpen\(true\)/);
  assert.match(page, /if \(takesRequestInstead\) \{\s*setClassFormOpen\(true\)/);
  assert.match(page, /if \(takesDirectClassRequest\) \{\s*setMessageOpen\(true\)/);
  assert.match(page, /takesDirectClassRequest && direct \? \(\s*<DirectRequestCta[\s\S]*?open=\{messageOpen\}/);
  assert.match(page, /hasDirectRequest: classRequestFallback !== null/);
  assert.match(page, /open=\{classFormOpen\}/);
  assert.match(page, /onRequestInstead=\{takesRequestInstead/);
  assert.match(page, /toast\.error\("Организатор пока не подключил приём заявок/);
});

test("class sign-up is a booking request with a status, not a message", () => {
  const page = read("./OfferPageView.tsx");
  const form = read("./class-card/ClassRequestOverlay.tsx");
  assert.match(form, /\/class-request/);
  assert.match(form, /RequestSent requestNumber=\{requestNumber\}/);
  assert.doesNotMatch(page, /bookingIntent/);
});
