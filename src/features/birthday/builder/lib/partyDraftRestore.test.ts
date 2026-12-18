import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  builderStateFromDraft, canContinueDraft, partyDraftContinueHref, partyReviewScope, partyReviewStorageKey,
} from "./partyDraftRestore";
import { calendarDateKeyToIso } from "./partyDate";
import type { BirthdayBuilderState } from "../types/builder";

const current = {
  quiz: { placeType: null, guestsGroup: null, dateRangeFrom: null, dateRangeTo: null },
  selection: { selectedBaseId: "old", selectedAddonIds: ["x"] },
  validation: { conflicts: [] },
  ui: { currentStep: "when" },
  partyPlanning: { dateIso: null, timeStart: null, timeEnd: null, selectedVenueBookingDurationHours: 3, itemSchedules: {} },
} as unknown as BirthdayBuilderState;
const draft = {
  id: "p1", status: "DRAFT", citySlug: "minsk", venueMode: "PACKAGE",
  eventDate: "2026-12-05T00:00:00.000Z", childrenCount: 8,
  items: [
    { role: "ANCHOR", offerId: "pkg" }, { role: "INCLUDED", offerId: "cake" },
    { role: "STANDALONE", offerId: "photo" }, { role: "ADDON", offerId: null },
  ],
};

const next = builderStateFromDraft(current, draft)!;
assert.equal(next.ui.currentStep, "done");
assert.equal(next.quiz.placeType, "PACKAGE");
assert.equal(next.quiz.guestsGroup, "5-10");
assert.equal(calendarDateKeyToIso(next.quiz.dateRangeFrom), "2026-12-05");
assert.equal(next.partyPlanning.dateIso, "2026-12-05");
// Only the anchor and explicitly chosen services; included package parts are restored by the review step.
assert.deepEqual(next.selection, { selectedBaseId: "pkg", selectedAddonIds: ["photo"] });
// Sent, cancelled, anchorless or unknown-format drafts are not reopened in the builder.
assert.equal(builderStateFromDraft(current, { ...draft, status: "ANCHOR_PENDING" }), null);
assert.equal(builderStateFromDraft(current, { ...draft, items: [] }), null);
assert.equal(builderStateFromDraft(current, { ...draft, venueMode: "MOON" }), null);
assert.equal(builderStateFromDraft(current, { ...draft, childrenCount: null })!.quiz.guestsGroup, null);

assert.equal(partyDraftContinueHref("minsk", "p 1"), "/minsk/birthday/make?draft=p%201");
assert.equal(partyReviewStorageKey(partyReviewScope("u", "minsk", "VENUE", "o")), 'mamago:party-review:["u","minsk","VENUE","o"]');

// The review step and the reopen path must share the same storage key.
const review = readFileSync(new URL("../components/steps/StepReview.tsx", import.meta.url), "utf8");
assert.match(review, /partyReviewScope\(ownerId, citySlug, venueMode, selectedBaseId\)/);
assert.doesNotMatch(review, /"mamago:party-review:"/);
const page = readFileSync(new URL("../../../../app/(public)/me/birthdays/[id]/page.tsx", import.meta.url), "utf8");
assert.match(page, /continueHref: canContinueDraft\(party\) \? partyDraftContinueHref/);
// No redirect: the party page keeps the only way to cancel a saved draft.
assert.doesNotMatch(page, /redirect\(partyDraftContinueHref/);
const shell = readFileSync(new URL("../components/BirthdayBuilderShell.tsx", import.meta.url), "utf8");
assert.match(shell, /submissionFlowRef\.current = \{ draft: null/, "a reopened draft never inherits the one in memory");
assert.match(shell, /currentStep === "done" && !openingDraft && <StepReview/);

const gate = readFileSync(new URL("../hooks/useBirthdayBuilderWithGate.ts", import.meta.url), "utf8");
assert.match(gate, /if \(!isAuthenticated\) clearRequestedDraft\(\);/, "a dismissed login prompt drops the draft link");

console.log("partyDraftRestore: ok");

// A draft the builder cannot reopen must stay on the party page (no redirect loop).
assert.equal(canContinueDraft({ status: "DRAFT", venueMode: "HOME", items: [{ role: "STANDALONE", offerId: "o" }] }), false);
assert.equal(canContinueDraft({ status: "DRAFT", venueMode: "UNKNOWN", items: [{ role: "ANCHOR", offerId: "o" }] }), false);
assert.equal(canContinueDraft({ status: "SENT", venueMode: "HOME", items: [{ role: "ANCHOR", offerId: "o" }] }), false);
assert.equal(canContinueDraft({ status: "DRAFT", venueMode: "HOME", items: [{ role: "ANCHOR", offerId: "o" }] }), true);
