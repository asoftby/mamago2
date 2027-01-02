import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  isNewRequestPausedForProductType,
  isNewRequestSectionPaused,
  newRequestSectionForProductType,
} from "./newRequestPause";

// Released section (DEV/test, or PROD with the flag): open unless explicitly paused.
const dev = { APP_ENV: "test" };
assert.equal(isNewRequestSectionPaused("classes", dev), false);
assert.equal(isNewRequestSectionPaused("birthday", dev), false);
assert.equal(isNewRequestSectionPaused("classes", { ...dev, PAUSE_NEW_CLASS_REQUESTS: "1" }), false);
assert.equal(isNewRequestSectionPaused("classes", { ...dev, PAUSE_NEW_CLASS_REQUESTS: " TRUE " }), true);
assert.equal(isNewRequestSectionPaused("birthday", { ...dev, PAUSE_NEW_CLASS_REQUESTS: "true" }), false, "sections are independent");
assert.equal(isNewRequestSectionPaused("birthday", { ...dev, PAUSE_NEW_BIRTHDAY_REQUESTS: "true" }), true);

// PROD (and an unknown environment) refuses new requests until the section is released.
for (const env of [{ APP_ENV: "production" }, {}]) {
  assert.equal(isNewRequestSectionPaused("classes", env), true);
  assert.equal(isNewRequestSectionPaused("birthday", env), true);
}
const classesLive = { APP_ENV: "production", ENABLE_PUBLIC_CLASSES: "true" };
assert.equal(isNewRequestSectionPaused("camps", classesLive), true, "camps have their own release flag");
const campsLive = { APP_ENV: "production", ENABLE_PUBLIC_CAMPS: "true" };
assert.equal(isNewRequestSectionPaused("camps", campsLive), false);
assert.equal(isNewRequestSectionPaused("camps", { ...campsLive, PAUSE_NEW_CLASS_REQUESTS: "true" }), true, "one kill switch");
assert.equal(isNewRequestSectionPaused("classes", classesLive), false);
assert.equal(isNewRequestSectionPaused("birthday", classesLive), true, "sections are released independently");
const catalogueOnly = { APP_ENV: "production", ENABLE_PUBLIC_BIRTHDAY: "true" };
assert.equal(isNewRequestSectionPaused("birthday", catalogueOnly), false, "separate party requests work without the builder");
assert.equal(isNewRequestSectionPaused("birthday", { ...catalogueOnly, ENABLE_PUBLIC_BIRTHDAY_BUILDER: "true" }), false);
assert.equal(isNewRequestSectionPaused("classes", { ...classesLive, PAUSE_NEW_CLASS_REQUESTS: "true" }), true);

// Product types: classes include camps; place visits and anything else are never paused.
for (const type of ["ONE_TIME_ACTIVITY", "REGULAR_ACTIVITY"]) assert.equal(newRequestSectionForProductType(type), "classes");
assert.equal(newRequestSectionForProductType("CAMP"), "camps");
for (const type of ["PARTY_SERVICE", "PARTY_PACKAGE"]) assert.equal(newRequestSectionForProductType(type), "birthday");
assert.equal(newRequestSectionForProductType("PLACE_VISIT"), null);
assert.equal(newRequestSectionForProductType(null), null);
const both = { APP_ENV: "test", PAUSE_NEW_CLASS_REQUESTS: "true", PAUSE_NEW_BIRTHDAY_REQUESTS: "true" };
assert.equal(isNewRequestPausedForProductType("PLACE_VISIT", both), false);
assert.equal(isNewRequestPausedForProductType("CAMP", { APP_ENV: "test", PAUSE_NEW_CLASS_REQUESTS: "true" }), true);
assert.equal(isNewRequestPausedForProductType("PARTY_PACKAGE", { APP_ENV: "test", PAUSE_NEW_CLASS_REQUESTS: "true" }), false);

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
assert.ok(campShift.indexOf('isNewRequestSectionPaused("camps")') >= 0 &&
  campShift.indexOf('isNewRequestSectionPaused("camps")') < campShift.indexOf("createBookingWithInitialActivity("));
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
assert.match(party, /!isDeferredPublicFeatureEnabled\("birthdayBuilder"\) \|\| isNewRequestSectionPaused/,
  "a scenario is submitted only while the builder is released");

console.log("newRequestPause.test.ts: OK");
