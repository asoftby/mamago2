import assert from "node:assert/strict";
import test from "node:test";
import { partyOfferFacts } from "./partyOfferFacts";

const empty = { category: null, partyLocationType: null, minChildren: null, maxChildren: null, occasions: [], details: null };

test("shows only what the business filled in", () => {
  assert.deepEqual(partyOfferFacts(empty), []);
  const facts = partyOfferFacts({ ...empty, minChildren: 6, maxChildren: 14, partyLocationType: "BOTH", details: { durationMinutes: 120 },
    offerBooking: { leadTimeHours: 72, maxExtensionHours: 2, extensionHourPriceByn: 50 } });
  assert.deepEqual(facts.map((f) => f.id), ["duration", "children", "location", "lead", "extension"]);
  assert.equal(facts[1].value, "6–14");
  assert.equal(facts[4].value, "до 2 ч, 50 BYN за час");
});
