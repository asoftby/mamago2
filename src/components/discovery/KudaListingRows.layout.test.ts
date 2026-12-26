import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("./KudaMasonryListing.tsx", import.meta.url), "utf8");

test("Kuda listing uses the shared ordered masonry and the home event card", () => {
  assert.ok(source.includes("<OrderedMasonryGrid items={primaryRows}"));
  assert.ok(source.includes("<OrderedMasonryGrid items={secondaryRows}"));
  assert.ok(source.includes("<EventCard") && !source.includes("EventRow"));
});

test("priority covers, analytics and back-restore are kept", () => {
  assert.ok(source.includes("PRIORITY_COUNT") && source.includes("AnalyticsCardViewTracker"));
  assert.ok(source.includes("isBackForwardNavigation") && source.includes("sessionStorage"));
});
