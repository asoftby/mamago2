import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { linkedEventPlanCaption, withEventCardPlanDate, type EventCardCta } from "@/lib/event/eventCardCta";
import { planCardCta } from "@/features/my-plan/lib/planCardCta";

const ticket: EventCardCta = { kind: "link", label: "Купить билет", url: "https://tickets.example/e/1" };
const booking: EventCardCta = { kind: "booking", label: "Записаться" };
const now = new Date("2026-12-08T10:00:00Z");

// Outside links get the nearest upcoming day (Minsk), own booking never does.
assert.deepEqual(withEventCardPlanDate(ticket, new Date("2026-12-13T21:30:00Z"), now), { ...ticket, planDate: "2026-12-14" });
assert.deepEqual(withEventCardPlanDate(ticket, new Date("2026-12-01T10:00:00Z"), now), ticket, "past start: no auto-add");
assert.deepEqual(withEventCardPlanDate(ticket, null, now), ticket, "no dates: no auto-add");
assert.deepEqual(withEventCardPlanDate(booking, new Date("2026-12-13T10:00:00Z"), now), booking);
assert.equal(withEventCardPlanDate(null, new Date("2026-12-13T10:00:00Z"), now), null);

// Honest caption (decision 2026-12-08).
assert.match(linkedEventPlanCaption("Купить билет"), /^Мы не знаем, купили ли вы билет, но добавили событие в План, чтобы не забыть$/);
assert.match(linkedEventPlanCaption("Записаться"), /записались ли вы/);

// Plan card button: only while nothing is booked, the day has not passed and the event is on sale.
const base = { cta: booking, unavailable: false, date: "2026-12-13", todayKey: "2026-12-08" };
assert.deepEqual(planCardCta(base), booking);
assert.deepEqual(planCardCta({ ...base, cta: ticket }), ticket);
for (const status of ["NEW", "CONFIRMED", "COMPLETED"]) assert.equal(planCardCta({ ...base, bookingStatus: status }), null, status);
for (const status of ["REJECTED", "CANCELLED", "EXPIRED"]) assert.deepEqual(planCardCta({ ...base, bookingStatus: status }), booking, status);
assert.equal(planCardCta({ ...base, date: "2026-12-07" }), null, "past day");
assert.equal(planCardCta({ ...base, unavailable: true }), null, "withdrawn event");
assert.equal(planCardCta({ ...base, itemStatus: "CANCELLED" }), null);
assert.equal(planCardCta({ ...base, cta: null }), null);

// Contracts: automatic add never moves an existing plan item; guests are skipped.
const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const route = read("../../app/api/save/plan/route.ts");
const guard = route.slice(route.indexOf("if (keepExisting === true)"));
assert.ok(guard.indexOf("resolvePlanActivityOccurrence(") < guard.indexOf("addPlanItem("), "keepExisting checks before writing");
assert.match(guard, /occurrence\.kind !== "create"[\s\S]{0,200}kept: true/);
const helper = read("./addLinkedEventToPlan.ts");
assert.match(helper, /keepExisting: true/);
assert.match(helper, /if \(!res\.ok\) return;/, "401 for guests stays silent");
// Plan DTO exposes only the small action, never scheduleJson.
const dto = read("../../server/services/manualPlanEntry.service.ts");
assert.match(dto, /cta: row\.activity\.type === "EVENT" \? resolveEventCardCta\(\{ \.\.\.row\.activity, hasBookableSlot \}\) : null/);
assert.match(dto, /loadBookableEventCardIds\(activities, now\)/);
assert.doesNotMatch(dto.slice(dto.indexOf("export function toFamilyCalendarItemDto")), /scheduleJson: row/);
// «В план» on an event that needs registration offers «Записаться».
const toastFile = read("./toastAddedToPlan.ts");
assert.match(toastFile, /description: "Нужна предварительная запись"/);
assert.match(toastFile, /label: "Записаться"/);
const page = read("../../components/event-page/EventPageView.tsx");
assert.equal((page.match(/toastAddedToPlan\([^)]*prebookAction\)/g) ?? []).length, 2);

// Keep the plan occurrence identity through the lazy booking form and POST.
assert.match(read("../../app/(public)/me/plan/PlanItemCard.tsx"), /<EventCardCtaButton[\s\S]*?planItemId=\{item.id\}/);
assert.match(read("../../components/events/EventCardCtaButton.tsx"), /<EventCardBookingLauncher[\s\S]*?planItemId=\{planItemId\}/);
assert.match(read("../../components/events/EventCardBookingLauncher.tsx"), /<EventSimpleBookingModal[\s\S]*?planItemId=\{planItemId\}/);
assert.match(read("../../components/event-page/EventSimpleBookingModal.tsx"), /publicationId: booking.activityId,\s*\.\.\.\(planItemId \? \{ planItemId \} : \{\}\)/);
console.log("prebook plan tests: OK");
