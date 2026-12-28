import assert from "node:assert/strict";
import test from "node:test";
import { projectOfferAudience } from "./classesDiscoveryFeed";

test("unrestricted offer preserves typed age policy despite numeric fallback", () => {
  assert.deepEqual(
    projectOfferAudience({
      ageMinMonths: null,
      ageMaxMonths: null,
      agePolicy: "UNRESTRICTED",
    }),
    {
      ageFrom: 0,
      ageTo: 18,
      agePolicy: "UNRESTRICTED",
    },
  );
});

test("adult-only offer projects canonical adult bounds", () => {
  assert.deepEqual(
    projectOfferAudience({
      ageMinMonths: null,
      ageMaxMonths: null,
      agePolicy: "ADULT_ONLY",
    }),
    {
      ageFrom: 18,
      ageTo: 99,
      agePolicy: "ADULT_ONLY",
    },
  );
});

// «Для кого»: a class fits when its range overlaps any chosen group.
void import("./classesDiscoveryFeed").then(({ buildClassesAgeWhere }) => {
  assert.equal(buildClassesAgeWhere([]), null);
  const where = buildClassesAgeWhere(["3-5"]);
  assert.equal(where?.OR?.length, 1);
  assert.deepEqual(where?.agePolicy, { not: "ADULT_ONLY" });
});
