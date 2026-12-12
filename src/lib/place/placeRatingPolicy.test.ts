import assert from "node:assert/strict";
import { selectPlaceRatingSummary } from "./placeRatingPolicy";
const google = { googleRating: 4.2, googleUserRatingsTotal: 1200 };
assert.deepEqual(selectPlaceRatingSummary({mamagoAverage: 5, mamagoCount: 4, ...google}), {value:4.2,count:1200,source:"GOOGLE"});
assert.deepEqual(selectPlaceRatingSummary({mamagoAverage: 4.8, mamagoCount: 5, ...google}), {value:4.8,count:5,source:"MAMAGO"});
assert.equal(selectPlaceRatingSummary({mamagoAverage: 5,mamagoCount:4,googleRating:null,googleUserRatingsTotal:null}), null);
console.log("place rating policy: OK");
