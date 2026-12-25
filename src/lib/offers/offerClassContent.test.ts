import assert from "node:assert/strict";
import { test } from "node:test";
import {
  businessTeacherInputSchema,
  classContentInputSchema,
  classContentOfferColumns,
  readClassGroupProfiles,
  readClassTeachers,
} from "./offerClassContent";
import { collectChangedOfferColumns, decidePublishedOfferEdit } from "./offerPublishedEditGate";
import { applyRevisionToOffer, buildRevisionProposal } from "./offerRevisionPayload";

const teacher = { id: "t1", name: "Анна", role: "Педагог", experienceMonths: 18, photoUrl: "/uploads/a.jpg", directions: ["Рисование"], groupIds: ["g1"] };
const parse = (value: unknown) => classContentInputSchema.parse(value);

test("a request without class content, or for another type, changes nothing", () => {
  assert.deepEqual(classContentOfferColumns(undefined, "REGULAR_ACTIVITY"), {});
  assert.deepEqual(classContentOfferColumns(parse({}), "REGULAR_ACTIVITY"), {});
  assert.deepEqual(classContentOfferColumns(parse({ languages: ["english"] }), "CAMP"), {});
});

test("group ages become the offer age used by the filters", () => {
  const columns = classContentOfferColumns(parse({
    groups: [{ id: "g2", ageGroups: ["5-7"] }, { id: "g1", ageGroups: ["3-5"], format: "ONLINE" }],
  }), "REGULAR_ACTIVITY");
  assert.deepEqual(columns.classAgeGroups, ["3-5", "5-7"]);
  assert.deepEqual([columns.agePolicy, columns.ageMinMonths, columns.ageMaxMonths], ["SPECIFIC", 36, 84]);
});

test("#nokids alone is adults only, an empty choice leaves the offer age alone", () => {
  const adults = classContentOfferColumns(parse({ ageGroups: ["18+"] }), "ONE_TIME_ACTIVITY");
  assert.deepEqual([adults.agePolicy, adults.ageMinMonths, adults.ageMaxMonths], ["ADULT_ONLY", null, null]);
  const empty = classContentOfferColumns(parse({ groups: [{ id: "g1" }] }), "REGULAR_ACTIVITY");
  assert.deepEqual(empty.classAgeGroups, []);
  assert.equal("agePolicy" in empty, false);
});

test("invalid values are rejected", () => {
  assert.equal(classContentInputSchema.safeParse({ groups: [{ id: "g1", ageGroups: ["4-6"] }] }).success, false);
  assert.equal(classContentInputSchema.safeParse({ groups: [{ id: "g1" }, { id: "g1" }] }).success, false);
  assert.equal(classContentInputSchema.safeParse({ languages: ["Английский язык"] }).success, false);
  assert.equal(classContentInputSchema.safeParse({ languages: ["own:Латынь"] }).success, true);
  for (const photoUrl of ["javascript:alert(1)", "//evil.example/a.jpg"]) {
    assert.equal(classContentInputSchema.safeParse({ teachers: [{ ...teacher, photoUrl }] }).success, false);
  }
  assert.equal(businessTeacherInputSchema.safeParse({ name: " " }).success, false);
  assert.equal(businessTeacherInputSchema.safeParse({ name: "Анна", businessId: "other" }).success, false);
});

test("content of a published class goes to moderation and survives the revision round trip", () => {
  const columns = classContentOfferColumns(parse({ teachers: [teacher], groups: [{ id: "g1", ageGroups: ["3-5"] }] }), "REGULAR_ACTIVITY");
  const live = { classTeachers: null, classGroupProfiles: null, classAgeGroups: [], agePolicy: "UNKNOWN", ageMinMonths: null, ageMaxMonths: null };
  const changedColumns = collectChangedOfferColumns(columns, live);
  const decision = decidePublishedOfferEdit({ role: "USER", currentStatus: "PUBLISHED", changedColumns });
  assert.deepEqual(decision.operationalColumns, []);
  assert.deepEqual([...decision.contentColumns].sort(), [...changedColumns].sort());

  const proposal = buildRevisionProposal(decision.contentColumns, columns);
  const seen = applyRevisionToOffer(live as Record<string, unknown>, proposal);
  assert.equal(readClassTeachers(seen.classTeachers)[0].experienceMonths, 18);
  assert.deepEqual(readClassGroupProfiles(seen.classGroupProfiles)[0].ageGroups, ["3-5"]);
  assert.deepEqual(collectChangedOfferColumns(columns, seen), [], "saving the same form again is not an edit");
});

test("reading skips damaged entries and accepts old offers", () => {
  assert.deepEqual(readClassTeachers(null), []);
  assert.equal(readClassTeachers([{ broken: true }, teacher]).length, 1);
});
