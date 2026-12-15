import assert from "node:assert/strict";

import {
  getCityFromPath,
  getDiscoveryIntentForMePath,
  getDiscoveryIntentForPublicationPath,
  getIntentFromPath,
  isCityHubPath,
  isEventCategoryHubPath,
  isDiscoveryListingPath,
  isPublicationDetailPath,
} from "./intent";

assert.equal(getCityFromPath("/minsk"), "minsk");
assert.equal(getCityFromPath("/minsk/events"), "minsk");
assert.equal(getCityFromPath("/me/ideas"), null);
assert.equal(getCityFromPath("/me/plan"), null);
assert.equal(getCityFromPath("/admin"), null);
assert.equal(getCityFromPath("/business/dashboard"), null);

assert.equal(isCityHubPath("/minsk"), true);
assert.equal(isCityHubPath("/marina-gorka"), true);
assert.equal(isCityHubPath("/unknown-city"), false);
assert.equal(isCityHubPath("/me"), false);

assert.equal(getIntentFromPath("/minsk/events"), "kuda");
assert.equal(getIntentFromPath("/minsk/events/category/theatre"), "kuda");
assert.equal(isDiscoveryListingPath("/minsk/events/category/theatre"), true);
assert.equal(getIntentFromPath("/admin/events/category/theatre"), null);
assert.equal(getIntentFromPath("/minsk/classes"), "classes");
assert.equal(getIntentFromPath("/me/events"), null);
assert.equal(getIntentFromPath("/admin/events"), null);
assert.equal(getIntentFromPath("/unknown-city/events"), null);

assert.equal(isPublicationDetailPath("/minsk/events/master-klass"), true);
assert.equal(isPublicationDetailPath("/minsk/activity/abc123"), true);
assert.equal(isPublicationDetailPath("/me/events/master-klass"), false);
assert.equal(isPublicationDetailPath("/unknown-city/events/master-klass"), true);
assert.equal(isEventCategoryHubPath("/minsk/events/category/theatre"), true);
assert.equal(isEventCategoryHubPath("/minsk/events/master-klass"), false);
assert.equal(isPublicationDetailPath("/minsk/events/category/theatre"), false,
  "category hubs are listings, not event detail cards");

assert.equal(getDiscoveryIntentForPublicationPath("/minsk/events/some-slug"), "kuda");
assert.equal(getDiscoveryIntentForPublicationPath("/minsk/activity/abc"), "kuda");
assert.equal(getDiscoveryIntentForPublicationPath("/minsk/events/category/theatre"), null,
  "do not hydrate listing session filters onto category hubs");
assert.equal(getDiscoveryIntentForMePath("/me"), "kuda");
assert.equal(getDiscoveryIntentForMePath("/me/plan"), "kuda");
assert.equal(getDiscoveryIntentForMePath("/minsk/events"), null);

console.log("intent city routing tests: OK");
