import assert from "node:assert/strict";
import test from "node:test";
import { seasonallyCurrentJournalWhere } from "./seasonalJournal";
import { getEditorialSeasonStatus, needsEditorialAttention } from "./editorialSeasonStatus";

test("evergreen articles stay eligible even without active occasions", () => {
  const where = seasonallyCurrentJournalWhere([]);
  const alternatives = where.OR as Record<string, unknown>[];
  assert.deepEqual(alternatives[0], { occasionId: null });
  assert.equal(alternatives.some((item) => "seasonReviewedForStart" in item), false);
});

test("only approved active occasion season enters recommended journal feeds", () => {
  const start = new Date("2026-10-01T00:00:00Z");
  const where = seasonallyCurrentJournalWhere([{ id: "halloween", startsAt: start }]);
  assert.deepEqual((where.OR as Record<string, unknown>[]).at(-1), {
    occasionId: "halloween",
    seasonReviewedForStart: start,
  });
});

test("a new startsAt needs editorial review for the new season", () => {
  const oldStart = new Date("2026-10-01T00:00:00Z");
  const nextStart = new Date("2027-10-01T00:00:00Z");
  const previous = seasonallyCurrentJournalWhere([{ id: "halloween", startsAt: oldStart }]);
  const next = seasonallyCurrentJournalWhere([{ id: "halloween", startsAt: nextStart }]);
  assert.notDeepEqual((previous.OR as unknown[]).at(-1), (next.OR as unknown[]).at(-1));
});

test("occasions without active dates are not stamped as a current season", () => {
  const where = seasonallyCurrentJournalWhere([{ id: "undated", startsAt: null }]);
  assert.equal((where.OR as unknown[]).length, 3);
});

test("editorial review queue distinguishes unclassified, expired and current publications", () => {
  const startsAt = new Date("2026-11-15T00:00:00Z");
  const endsAt = new Date("2027-01-15T23:59:59Z");
  const now = new Date("2026-12-07T12:00:00Z");
  const occasion = { type: "HOLIDAY" as const, isActive: true, startsAt, endsAt };
  const article = { status: "PUBLISHED", publicationType: "ARTICLE", occasion, seasonReviewedForStart: null };
  assert.equal(getEditorialSeasonStatus({ ...article, occasion: null }, now), "UNCLASSIFIED");
  assert.equal(getEditorialSeasonStatus({ ...article, occasion: null, evergreenConfirmedAt: now }, now), "EVERGREEN");
  assert.equal(getEditorialSeasonStatus({ ...article, evergreenConfirmedAt: now }, now), "REVIEW");
  assert.equal(getEditorialSeasonStatus(article, now), "REVIEW");
  assert.equal(getEditorialSeasonStatus({ ...article, seasonReviewedForStart: new Date("2025-11-15T00:00:00Z") }, now), "REVIEW");
  const approved = { ...article, seasonReviewedForStart: startsAt };
  assert.equal(getEditorialSeasonStatus(approved, startsAt), "CURRENT");
  assert.equal(getEditorialSeasonStatus(approved, endsAt), "CURRENT");
  assert.equal(getEditorialSeasonStatus(approved, new Date("2026-11-14")), "UPCOMING");
  assert.equal(getEditorialSeasonStatus(article, new Date("2026-11-14")), "REVIEW");
  assert.equal(getEditorialSeasonStatus(approved, new Date("2027-01-16")), "EXPIRED");
  assert.equal(getEditorialSeasonStatus({ ...article, occasion: { ...occasion, isActive: false } }, now), "INACTIVE");
  assert.equal(getEditorialSeasonStatus({ ...article, occasion: { ...occasion, startsAt: null } }, now), "NON_SEASONAL");
  assert.equal(getEditorialSeasonStatus({ ...article, occasion: { ...occasion, type: "FAMILY" } }, now), "NON_SEASONAL");
  assert.equal(getEditorialSeasonStatus({ ...article, publicationType: "COLLECTION" }, now), "REVIEW");
  assert.equal(getEditorialSeasonStatus({ ...article, publicationType: "BREAKING_NEWS" }, now), null);
  assert.equal(getEditorialSeasonStatus({ ...article, status: "DRAFT" }, now), null);
});

test("attention queue holds undecided materials and stale links, not finished decisions", () => {
  for (const editorialSeasonStatus of ["UNCLASSIFIED", "REVIEW", "INACTIVE"] as const) {
    assert.equal(needsEditorialAttention({ editorialSeasonStatus }), true);
  }
  for (const editorialSeasonStatus of ["EVERGREEN", "CURRENT", "UPCOMING", "EXPIRED", "NON_SEASONAL"] as const) {
    assert.equal(needsEditorialAttention({ editorialSeasonStatus, staleReferences: [] }), false);
  }
  assert.equal(needsEditorialAttention({ editorialSeasonStatus: "EVERGREEN", staleReferences: ["Ёлка"] }), true);
});
