import assert from "node:assert/strict";
import { test } from "node:test";
import {
  contentAssistantEditHref,
  getEventContentIssues,
  getPlaceContentIssues,
  groupContentRecommendations,
} from "./contentAssistant";
import { parsePlaceEditorStepQuery } from "./placeEditorStepQuery";

const place = {
  description: "<p> </p>", agePolicy: "UNKNOWN", ageTags: [],
  images: [], openingHoursId: null,
  phone: null, phone2: null, phone3: null, website: null, instagramHandle: null, instagramUrl: null,
};
const event = {
  description: null, agePolicy: "UNKNOWN", ageTags: [],
  coverImageId: null, coverImageUrl: null,
  ageMinMonths: null, ageMaxMonths: null, ageLabel: null,
};

test("place: absent content is actionable; complete information clears recommendations", () => {
  assert.deepEqual(getPlaceContentIssues(place), ["description", "photos", "hours", "contacts", "age"]);
  assert.deepEqual(getPlaceContentIssues({
    ...place, description: "<p>Детская студия</p>", agePolicy: "UNRESTRICTED",
    images: [{ id: "gallery" }], openingHoursId: "hours", instagramHandle: "studio",
  }), []);
});

test("event: legacy cover and age data count, adult-only is not missing", () => {
  assert.deepEqual(getEventContentIssues(event), ["description", "photos", "age"]);
  assert.deepEqual(getEventContentIssues({ ...event, description: "Концерт", coverImageUrl: "/legacy.jpg", ageMinMonths: 72 }), []);
  assert.deepEqual(getEventContentIssues({ ...event, description: "Концерт", coverImageId: "asset", agePolicy: "ADULT_ONLY" }), []);
});

test("recommendations group by problem and link to a specific editor step", () => {
  const groups = groupContentRecommendations([
    { kind: "place", id: "a", title: "Место", issues: ["photos", "hours"] },
    { kind: "event", id: "b", title: "Событие", issues: ["photos"] },
  ]);
  assert.equal(groups[0]?.publications.length, 2);
  assert.equal(groups[1]?.publications.length, 1);
  const href = contentAssistantEditHref("place", "x/y", "hours");
  assert.match(href, /\/editor\/place\/x%2Fy\/edit/);
  const query = new URL(href, "https://example.test").searchParams;
  assert.equal(parsePlaceEditorStepQuery(query.get("step"), false), 5);
  assert.equal(parsePlaceEditorStepQuery(query.get("step"), true), 5);
  assert.equal(query.get("returnTo"), "/business/dashboard");
  assert.match(contentAssistantEditHref("event", "b", "photos"), /step=media/);
});
