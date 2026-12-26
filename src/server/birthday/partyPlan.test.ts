import assert from "node:assert/strict";
import { buildPartyPlan, type PartyPlanSource } from "./partyPlan";

type Item = PartyPlanSource["items"][number];
const item = (patch: Partial<Item>): Item => ({
  role: "STANDALONE", status: "CONFIRMED", category: "PHOTO", position: 1, note: null, prepaidAt: null,
  serviceStart: null, serviceEnd: null, packageTitle: null, confirmedPriceByn: null,
  offer: { title: "Фотограф", bookingPhone: null, contactPhone: "+375 29 000-00-00", place: { title: "Студия", phone: null } },
  ...patch,
});

const plan = buildPartyPlan({
  status: "AGREED", childName: "Аня", childAge: 6, venueMode: "VENUE",
  eventDate: new Date("2026-12-05T00:00:00Z"), timeFrom: "12:00", timeTo: "14:30", childrenCount: 8, adultsCount: 2,
  items: [
    item({ role: "ANCHOR", category: "VENUE", position: 0, note: " Тема: пираты ", confirmedPriceByn: "300",
      prepaidAt: new Date(), serviceStart: new Date("2026-12-05T12:00:00+03:00"), serviceEnd: new Date("2026-12-05T14:30:00+03:00"),
      offer: { title: "Зал «Парус»", bookingPhone: "+375 17 111-11-11", contactPhone: null, place: { title: "Парус", phone: null } } }),
    item({ role: "INCLUDED", category: "CAKE", position: 1, packageTitle: "Торт" }),
    item({ position: 2, confirmedPriceByn: "150", serviceStart: new Date("2026-12-05T12:30:00+03:00") }),
    item({ position: 3, status: "REQUESTED", category: "SHOW" }),
    item({ position: 4, status: "CANCELLED", category: "DECOR" }),
  ],
});

assert.equal(plan.childLine, "Аня, 6 лет");
assert.equal(plan.durationMinutes, 150);
assert.equal(plan.guests, "8 детей, 2 взрослых");
assert.deepEqual(plan.services.map(s => s.title), ["Зал «Парус»", "Фотограф"], "ordered by service time; only confirmed");
assert.equal(plan.services[0].time, "12:00–14:30", "service time matches the party time in Minsk, not UTC");
assert.equal(plan.services[1].time, "12:30", "start without an end");
assert.equal(plan.services[0].phone, "+375 17 111-11-11", "booking phone wins");
assert.equal(plan.services[0].prepaid, true);
assert.deepEqual(plan.packageParts, ["Торт"]);
assert.equal(plan.totalByn, 450);
assert.equal(plan.pendingCount, 1, "cancelled services are not pending");
assert.equal(plan.wishes, "Тема: пираты");

const small = buildPartyPlan({
  status: "AGREED", childName: null, childAge: 3, venueMode: "PACKAGE", eventDate: null, timeFrom: null, timeTo: null,
  childrenCount: 21, adultsCount: 1,
  items: [item({ role: "ANCHOR", position: 0 }), item({ role: "INCLUDED", category: "ANIMATOR", position: 1 })],
});
assert.deepEqual(small.packageParts, ["Аниматор"], "parents see a name, not the category code");
assert.equal(small.childLine, "Именинник, 3 года");
assert.equal(small.guests, "21 ребёнок, 1 взрослый");

console.log("partyPlan.test.ts: OK");
