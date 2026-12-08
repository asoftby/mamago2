import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveEventCardCta } from "./eventCardCta";

const own = { bookingEnabled: true, businessId: "b1" };

// Own booking form for request, pre-registration (internal), simple booking and time slots.
for (const [participationMode, bookingMode] of [
  ["request", "REQUEST_ONLY"],
  ["simple-booking", "REQUEST_ONLY"],
  ["time-slots", "USE_PUBLICATION_SLOTS"],
  ["time-slots", "USE_PUBLICATION_DATES"],
] as const) {
  assert.deepEqual(resolveEventCardCta({ ...own, bookingMode, scheduleJson: { participationMode } }),
    { kind: "booking", label: "Записаться" }, participationMode);
}
assert.deepEqual(resolveEventCardCta({ ...own, bookingMode: "REQUEST_ONLY", scheduleJson: { participationMode: "prebook", prebookMethod: "internal" } }),
  { kind: "booking", label: "Записаться" });
// Legacy request without participationMode keeps its button.
assert.deepEqual(resolveEventCardCta({ ...own, bookingMode: "REQUEST_ONLY", scheduleJson: {} }),
  { kind: "booking", label: "Записаться" });

// Tickets and outside registration open the outside page.
assert.deepEqual(resolveEventCardCta({ scheduleJson: { participationMode: "external-link", ticketLink: "https://tickets.example/e/1" } }),
  { kind: "link", label: "Купить билет", url: "https://tickets.example/e/1" });
assert.deepEqual(resolveEventCardCta({ scheduleJson: { participationMode: "prebook", prebookMethod: "link", prebookUrl: "https://forms.example/x" } }),
  { kind: "link", label: "Записаться", url: "https://forms.example/x" });
assert.equal(resolveEventCardCta({ scheduleJson: { participationMode: "external-link", ticketLink: "javascript:alert(1)" } }), null);

// No button: walk-in, info, phone pre-registration, booking switched off, no business.
assert.equal(resolveEventCardCta({ ...own, bookingMode: "REQUEST_ONLY", scheduleJson: { participationMode: "walk-in" } }), null);
assert.equal(resolveEventCardCta({ scheduleJson: { participationMode: "prebook", prebookMethod: "phone", prebookPhone: "+375" } }), null);
assert.equal(resolveEventCardCta({ bookingEnabled: false, businessId: "b1", bookingMode: "REQUEST_ONLY", scheduleJson: { participationMode: "request" } }), null);
assert.equal(resolveEventCardCta({ bookingEnabled: true, businessId: null, bookingMode: "REQUEST_ONLY", scheduleJson: { participationMode: "request" } }), null);
assert.equal(resolveEventCardCta({ scheduleJson: null }), null);

// Lists stay light: the card never imports the booking form statically and
// fetches booking data only after a tap.
const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const button = read("../../components/events/EventCardCtaButton.tsx");
assert.match(button, /dynamic\(\s*\(\) => import\("\.\/EventCardBookingLauncher"\)/);
assert.doesNotMatch(button, /EventSimpleBookingModal|fetch\(/);
assert.doesNotMatch(read("../../components/events/EventCard.tsx"), /EventSimpleBookingModal|fetch\(/);
assert.match(read("../../components/events/EventCardBookingLauncher.tsx"), /\/api\/public\/events\/\$\{encodeURIComponent\(eventId\)\}\/booking/);

console.log("event card CTA tests: OK");
