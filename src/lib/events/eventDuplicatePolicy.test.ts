import assert from "node:assert/strict";
import { test } from "node:test";
import { exactDuplicateOccurrence, similarEventTitle } from "./eventDuplicatePolicy";

const a = { title: "Спектакль «Щелкунчик»", organizerId: "a", locationKey: "place:1", categoryId: "cat",
  starts: [new Date("2026-12-10T12:00:00Z")] };
test("title suggestions normalize age, punctuation and service words", () => {
  assert.equal(similarEventTitle("🎄 Спектакль «Щелкунчик» 6+", "Щелкунчик"), 1);
  assert.equal(similarEventTitle("Концерт", "Спектакль"), 0);
});
test("duplicate is same occurrence, not merely same title", () => {
  assert.equal(exactDuplicateOccurrence(a, {...a, title: 'Спектакль "Щелкунчик"'}), true);
  assert.equal(exactDuplicateOccurrence(a, {...a, starts: [new Date("2026-12-11T12:00:00Z")]}), false);
  assert.equal(exactDuplicateOccurrence(a, {...a, starts: [new Date("2026-12-10T15:00:00Z")]}), false);
  assert.equal(exactDuplicateOccurrence(a, {...a, organizerId: "other"}), false);
  assert.equal(exactDuplicateOccurrence(a, {...a, locationKey: "place:2"}), false);
  assert.equal(exactDuplicateOccurrence({...a, locationKey: null}, {...a, locationKey: null}), false);
  assert.equal(exactDuplicateOccurrence(a, {...a, starts: [...a.starts,new Date("2026-12-11T12:00:00Z")]}), true);
});
