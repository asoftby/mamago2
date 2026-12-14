import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  isNewRequestPausedForProductType,
  isNewRequestSectionPaused,
  newRequestSectionForProductType,
} from "./newRequestPause";

// Off by default; only an explicit "true" pauses a section.
assert.equal(isNewRequestSectionPaused("classes", {}), false);
assert.equal(isNewRequestSectionPaused("birthday", {}), false);
assert.equal(isNewRequestSectionPaused("classes", { PAUSE_NEW_CLASS_REQUESTS: "1" }), false);
assert.equal(isNewRequestSectionPaused("classes", { PAUSE_NEW_CLASS_REQUESTS: " TRUE " }), true);
assert.equal(isNewRequestSectionPaused("birthday", { PAUSE_NEW_CLASS_REQUESTS: "true" }), false, "sections are independent");
assert.equal(isNewRequestSectionPaused("birthday", { PAUSE_NEW_BIRTHDAY_REQUESTS: "true" }), true);

// Product types: classes include camps; place visits and anything else are never paused.
for (const type of ["ONE_TIME_ACTIVITY", "REGULAR_ACTIVITY", "CAMP"]) assert.equal(newRequestSectionForProductType(type), "classes");
for (const type of ["PARTY_SERVICE", "PARTY_PACKAGE"]) assert.equal(newRequestSectionForProductType(type), "birthday");
assert.equal(newRequestSectionForProductType("PLACE_VISIT"), null);
assert.equal(newRequestSectionForProductType(null), null);
const both = { PAUSE_NEW_CLASS_REQUESTS: "true", PAUSE_NEW_BIRTHDAY_REQUESTS: "true" };
assert.equal(isNewRequestPausedForProductType("PLACE_VISIT", both), false);
assert.equal(isNewRequestPausedForProductType("CAMP", { PAUSE_NEW_CLASS_REQUESTS: "true" }), true);
assert.equal(isNewRequestPausedForProductType("PARTY_PACKAGE", { PAUSE_NEW_CLASS_REQUESTS: "true" }), false);

// Wiring contracts: every public entry point for new requests checks the switch
// before writing; business manual entries and existing requests are not gated.
const booking = readFileSync("src/server/services/booking/booking.service.ts", "utf8");
function body(source: string, signature: string): string {
  const start = source.indexOf(signature);
  assert.ok(start >= 0, "missing " + signature);
  const next = source.indexOf("\nexport ", start + signature.length);
  return source.slice(start, next < 0 ? undefined : next);
}
const classSlot = body(booking, "export async function createPublicClassSlotBooking(");
assert.ok(classSlot.indexOf('isNewRequestSectionPaused("classes")') >= 0 &&
  classSlot.indexOf('isNewRequestSectionPaused("classes")') < classSlot.indexOf("reserveSlot("));
const campShift = body(booking, "export async function createCampShiftBooking(");
assert.ok(campShift.indexOf('isNewRequestSectionPaused("classes")') >= 0 &&
  campShift.indexOf('isNewRequestSectionPaused("classes")') < campShift.indexOf("createBookingWithInitialActivity("));
const publication = body(booking, "async function createPublicationBooking(");
const offerBranch = publication.slice(publication.indexOf("input.publicationType === PublicationType.OFFER"));
assert.match(offerBranch, /productType: true/);
assert.ok(offerBranch.indexOf("!manual && isNewRequestPausedForProductType(offer.productType)") >= 0 &&
  offerBranch.indexOf("!manual && isNewRequestPausedForProductType(offer.productType)") <
  offerBranch.indexOf("createBookingWithInitialActivity("));
assert.match(booking, /class NewRequestsPausedError extends BookingValidationError/,
  "public routes already map BookingValidationError to a client error");

const party = readFileSync("src/server/birthday/partySubmit.service.ts", "utf8");
const replayAt = party.indexOf('throw new PartyApiError(409, "Праздник уже отправлен")');
const pauseAt = party.indexOf('isNewRequestSectionPaused("birthday")');
assert.ok(replayAt > 0 && pauseAt > replayAt, "replays of already submitted parties are answered before the switch");
assert.ok(pauseAt < party.indexOf("prisma.$transaction"), "the switch runs before any write");

console.log("newRequestPause.test.ts: OK");
