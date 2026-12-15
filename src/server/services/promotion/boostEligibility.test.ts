import assert from "node:assert/strict";
import {
  getBoostablePublishedOfferWhere,
  isOfferBoostSurfacePublic,
} from "./boostEligibility";

// LX-03: Offer Boost is delivered only through the «Занятия» catalogue.
const prodOff = { APP_ENV: "production" };
const prodOn = { APP_ENV: "production", ENABLE_PUBLIC_CLASSES: "true" };

assert.equal(isOfferBoostSurfacePublic(prodOff), false);
assert.equal(isOfferBoostSurfacePublic({ ...prodOff, ENABLE_PUBLIC_CLASSES: "false" }), false);
assert.equal(isOfferBoostSurfacePublic({ ...prodOff, ENABLE_PUBLIC_BIRTHDAY: "true" }), false);
assert.equal(isOfferBoostSurfacePublic(prodOn), true);
assert.equal(isOfferBoostSurfacePublic({ APP_ENV: "dev" }), true);
assert.equal(isOfferBoostSurfacePublic({}), false, "missing APP_ENV must fail closed");

assert.deepEqual(getBoostablePublishedOfferWhere(new Date(), prodOff), { id: { in: [] } });
const enabled = getBoostablePublishedOfferWhere(new Date(), prodOn);
assert.ok("AND" in enabled && Array.isArray(enabled.AND));
assert.match(JSON.stringify(enabled), /ONE_TIME_ACTIVITY/);
assert.doesNotMatch(JSON.stringify(enabled), /PARTY_PACKAGE|CAMP/);

console.log("boostEligibility.test.ts: OK");
