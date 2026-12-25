import assert from "node:assert/strict";

import { offerPublicCitySlug } from "./offerPublicCity";
import { offerAccessTarget, offerOwnerBusinessId } from "./offerOwner";
import { offerStatusRequiresPlace } from "./offerPlaceRequirement";

function main() {
  assert.equal(offerStatusRequiresPlace("DRAFT"), false, "DRAFT may exist without a Place");
  assert.equal(offerStatusRequiresPlace("PENDING"), true, "PENDING requires a Place");
  assert.equal(offerStatusRequiresPlace("PUBLISHED"), true, "PUBLISHED requires a Place");
  assert.equal(offerStatusRequiresPlace("REJECTED"), false, "REJECTED (moderation-rejected, not a submission state) does not require a Place");

  const online = { productType: "REGULAR_ACTIVITY", classFormat: "ONLINE" };
  assert.equal(offerStatusRequiresPlace("PUBLISHED", online), false, "an online-only class may be published without a Place");
  assert.equal(offerStatusRequiresPlace("PENDING", { ...online, productType: "ONE_TIME_ACTIVITY" }), false);
  for (const classFormat of ["OFFLINE", "HYBRID", null]) {
    assert.equal(offerStatusRequiresPlace("PUBLISHED", { ...online, classFormat }), true, `${classFormat} class requires a Place`);
  }
  for (const productType of ["CAMP", "PLACE_VISIT", "PARTY_PACKAGE", null]) {
    assert.equal(offerStatusRequiresPlace("PUBLISHED", { ...online, productType }), true, `${productType} requires a Place`);
  }

  assert.equal(offerOwnerBusinessId({ ownerBusinessId: "own", place: { ownerBusinessId: "place" } }), "place", "the Place wins");
  assert.equal(offerOwnerBusinessId({ ownerBusinessId: "own", place: { ownerBusinessId: null } }), null, "a stale own id is ignored while a Place is set");
  assert.equal(offerOwnerBusinessId({ ownerBusinessId: "own", place: null }), "own");
  assert.equal(offerAccessTarget({ ownerBusinessId: null, place: null }), null);

  assert.equal(offerPublicCitySlug({ ...online, place: null }), "minsk");
  assert.equal(offerPublicCitySlug({ ...online, place: { city: { slug: "brest" } } }), "brest");
  assert.equal(offerPublicCitySlug({ ...online, classFormat: "OFFLINE", place: null }), null);
}

main();
console.log("offerPlaceRequirement tests: OK");
