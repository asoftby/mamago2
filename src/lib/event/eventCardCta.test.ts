import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildEventCardExternalCtaEvent, getConfiguredFutureSlotStarts, resolveEventCardCta } from "./eventCardCta";
import { restrictPlanBookingSlots } from "./planBookingOccurrence";
import { minskPlanDate } from "../../features/city-home/lib/familyHome";

const own = { bookingEnabled: true, businessId: "b1" };

// Own booking form for request and simple booking.
for (const participationMode of ["request", "simple-booking"] as const) {
  assert.deepEqual(resolveEventCardCta({ ...own, bookingMode: "REQUEST_ONLY", hasBookableSlot: true, scheduleJson: { participationMode } }),
    { kind: "booking", label: "Записаться" }, participationMode);
}
// Time slots / dates: only while a configured slot is ahead (same rule as the event page form).
const now = new Date("2026-12-08T10:00:00Z");
const timeSlots = (isoDate: string, startTime: string, capacity?: number) =>
  ({ participationMode: "time-slots", timeSlots: { dates: [{ isoDate, slots: [{ startTime, endTime: startTime ? "12:00" : "", capacity }] }] } });
assert.deepEqual(resolveEventCardCta({ ...own, bookingMode: "USE_PUBLICATION_SLOTS", hasBookableSlot: true, scheduleJson: timeSlots("2026-12-19", "10:00") }, now),
  { kind: "booking", label: "Записаться" });
assert.equal(resolveEventCardCta({ ...own, bookingMode: "USE_PUBLICATION_SLOTS", scheduleJson: timeSlots("2026-12-19", "10:00") }, now), null, "configuration alone cannot prove live availability");
assert.equal(resolveEventCardCta({ ...own, bookingMode: "USE_PUBLICATION_SLOTS", hasBookableSlot: true, scheduleJson: timeSlots("2026-12-08", "10:00") }, now), null, "past time today is not bookable");
assert.deepEqual(getConfiguredFutureSlotStarts({ ...own, bookingMode: "USE_PUBLICATION_SLOTS", scheduleJson: timeSlots("2026-12-19", "10:00") }, now).map(d => d.toISOString()), ["2026-12-19T07:00:00.000Z"]);
assert.deepEqual(resolveEventCardCta({ ...own, bookingMode: "USE_PUBLICATION_DATES", scheduleJson: timeSlots("2026-12-19", "") }, now),
  { kind: "booking", label: "Записаться" });
assert.equal(resolveEventCardCta({ ...own, bookingMode: "USE_PUBLICATION_SLOTS", scheduleJson: timeSlots("2026-12-01", "10:00") }, now), null, "only past slots");
assert.equal(resolveEventCardCta({ ...own, bookingMode: "USE_PUBLICATION_SLOTS", scheduleJson: timeSlots("2026-12-19", "10:00", 0) }, now), null, "no seats");
assert.equal(resolveEventCardCta({ ...own, bookingMode: "USE_PUBLICATION_SLOTS", scheduleJson: { participationMode: "time-slots" } }, now), null, "nothing configured");
assert.deepEqual(resolveEventCardCta({ ...own, bookingMode: "REQUEST_ONLY", hasBookableSlot: true, scheduleJson: { participationMode: "prebook", prebookMethod: "internal" } }),
  { kind: "booking", label: "Записаться" });
// Legacy request without participationMode keeps its button.
assert.deepEqual(resolveEventCardCta({ ...own, bookingMode: "REQUEST_ONLY", hasBookableSlot: true, scheduleJson: {} }),
  { kind: "booking", label: "Записаться" });

// An internal request without a server-verified date must not expose a dead CTA.
for (const scheduleJson of [{ participationMode: "request" }, { participationMode: "prebook", prebookMethod: "internal" }, {}]) {
  assert.equal(resolveEventCardCta({ ...own, bookingMode: "REQUEST_ONLY", scheduleJson }, now), null);
}

// Tickets and outside registration open the outside page.
assert.deepEqual(resolveEventCardCta({ scheduleJson: { participationMode: "external-link", ticketLink: "https://tickets.example/e/1" } }),
  { kind: "link", label: "Купить билет", url: "https://tickets.example/e/1" });
assert.deepEqual(resolveEventCardCta({ scheduleJson: { participationMode: "prebook", prebookMethod: "link", prebookUrl: "https://forms.example/x" } }),
  { kind: "link", label: "Записаться", url: "https://forms.example/x" });
assert.equal(resolveEventCardCta({ scheduleJson: { participationMode: "external-link", ticketLink: "javascript:alert(1)" } }), null);

// External clicks are intent only; no external URL, personal details, or purchase event.
const ticketEvent = buildEventCardExternalCtaEvent({
  eventId: "e1", citySlug: "minsk", cta: { kind: "link", label: "Купить билет", url: "https://tickets.example/e/1" },
});
assert.deepEqual(ticketEvent, {
  eventType: "CTA_CLICK", entityType: "EVENT", entityId: "e1", vertical: "CITY", citySlug: "minsk",
  meta: { source: "listing", targetAction: "buy", ctaSurface: "event_card_cover", external: true },
});
const registrationEvent = buildEventCardExternalCtaEvent({
  eventId: "e2", cta: { kind: "link", label: "Записаться", url: "https://forms.example/x" },
});
assert.deepEqual(registrationEvent, {
  eventType: "CTA_CLICK", entityType: "EVENT", entityId: "e2", vertical: "CITY",
  meta: { source: "listing", targetAction: "book", ctaSurface: "event_card_cover", external: true },
});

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
// Only the cover's link click emits the product event, once; no render-time request.
assert.equal(button.match(/postProductTelemetryEvent\(buildEventCardExternalCtaEvent\(/g)?.length, 1);
assert.match(button, /onClick=\{\(\) => \{[\s\S]*?if \(variant === "cover" \|\| variant === "row"\) \{\s*void postProductTelemetryEvent\(buildEventCardExternalCtaEvent\(\{ eventId, citySlug, cta \}\)\);/);
assert.doesNotMatch(read("../../components/events/EventCard.tsx"), /EventSimpleBookingModal|fetch\(/);
assert.match(read("../../components/events/EventCardBookingLauncher.tsx"), /\/api\/public\/events\/\$\{encodeURIComponent\(eventId\)\}\/booking/);

// The card CTA sits on the cover (bottom-right), outside the card link, once.
const card = read("../../components/events/EventCard.tsx");
assert.equal(card.match(/<EventCardCtaButton/g)?.length, 1);
assert.match(card, /<\/Link>[\s\S]*?style=\{\{ aspectRatio: coverRatio \}\}[\s\S]*?<EventCardCtaButton[^>]*variant="cover"/);
assert.match(button, /cover:.*bg-white\/90 text-neutral-900/);
assert.match(button, /backdrop-blur-xl backdrop-saturate-150/);
assert.match(button, /inline:.*bg-primary text-primary-foreground/);

// An external CTA must carry the same optional HOME context as the heart.
assert.match(card, /<EventCardCtaButton[^>]*planAttribution=\{saveMeta\?\.planAttribution\}/);
assert.match(button, /addLinkedEventToPlan\(\{[^}]*\bplanAttribution\b/);
assert.match(read("../my-plan/addLinkedEventToPlan.ts"), /body: JSON\.stringify\(\{[^}]*\.\.\.homePlanAttributionFields\(input\.planAttribution\)/);

const occurrenceAt = new Date("2026-12-19T07:00:00Z");
const selected = { ...own, occurrenceAt, hasBookableSlot: true, bookingMode: "USE_PUBLICATION_SLOTS" };
assert.equal(resolveEventCardCta({ ...selected, scheduleJson: timeSlots("2026-12-19", "11:00") }, now), null);
assert.equal(resolveEventCardCta({ ...selected, scheduleJson: timeSlots("2026-12-19", "10:00") }, now)?.kind, "booking");
assert.equal(resolveEventCardCta({ ...selected, bookingMode: "USE_PUBLICATION_DATES", scheduleJson: timeSlots("2026-12-20", "") }, now), null);

// A poster card given a recommended occurrence books that session, not the earliest one.
// The home list has no booking button at all: booking starts on the event page.
assert.doesNotMatch(read("../../features/city-home/components/CityHomeFamilyPicks.tsx"), /EventCardCtaButton|BookingLauncher/);
assert.match(card, /<EventCardCtaButton[^>]*planOccurrence=\{bookingOccurrence\}/);
assert.match(button, /<EventCardBookingLauncher[^>]*planOccurrence=\{planOccurrence\}/);
assert.match(read("../../components/events/EventCardBookingLauncher.tsx"), /<EventSimpleBookingModal[\s\S]*?planOccurrence=\{planOccurrence\}/);
assert.match(read("../../components/event-page/EventSimpleBookingModal.tsx"), /restrictPlanBookingSlots\(booking\.slots \?\? \[\], planOccurrence\)/);
const recommendedStartsAt = "2030-11-02T22:30:00Z"; // Next day, 01:30 in Minsk.
const recommendedOccurrence = { date: minskPlanDate(recommendedStartsAt), startsAt: recommendedStartsAt };
assert.equal(recommendedOccurrence.date, "2030-11-03");
const bookingSlots = [
  { id: "earlier", isoDate: "2030-11-02", startTime: "14:00" },
  { id: "recommended", isoDate: "2030-11-03", startTime: "01:30" },
  { id: "same-day-later", isoDate: "2030-11-03", startTime: "12:00" },
];
assert.deepEqual(restrictPlanBookingSlots(bookingSlots, recommendedOccurrence).map(slot => slot.id), ["recommended"]);
assert.deepEqual(restrictPlanBookingSlots(bookingSlots.filter(slot => slot.id !== "recommended"), recommendedOccurrence), []);
assert.deepEqual(restrictPlanBookingSlots(bookingSlots), bookingSlots, "generic cards still offer all sessions");
assert.deepEqual(restrictPlanBookingSlots([{ id: "day", isoDate: "2030-11-03", startTime: "" }], recommendedOccurrence).map(slot => slot.id), ["day"]);

console.log("event card CTA tests: OK");

// Билеты по ссылкам сеансов: карточка предлагает то же, что и страница события.
{
  const now = new Date("2026-12-23T09:00:00Z");
  const session = (day: string, buyUrl: string | null, isSaleOpen = true) =>
    ({ startsAt: new Date(`${day}T10:00:00Z`), buyUrl, isSaleOpen });
  const source = { scheduleJson: { participationMode: "external-link" }, sessions: [
    session("2026-12-30", "https://example.com/b"),
    session("2026-12-20", "https://example.com/past"),
    session("2026-12-26", "https://example.com/closed", false),
    session("2026-12-27", "https://example.com/a"),
  ] };
  const cta = resolveEventCardCta(source, now);
  assert.equal(cta?.kind === "link" && cta.url.startsWith("https://example.com/a"), true);
  assert.equal(resolveEventCardCta({ ...source, sessions: [] }, now), null);
}
