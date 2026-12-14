import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ScheduleMode } from "@prisma/client";
import {
  getActivityNotExpiredForPublicWhere,
  getPublicActivityDetailWhere,
  isPublicActivityDetailVisible,
  getPublicPageDetailWhere,
  getPublicPageIndexWhere,
  getPublicPublishedArticleWhere,
  getPublicPublishedOfferWhere,
  getPublicPublishedPlaceWhere,
  getPublicRouteDetailWhere,
  getPublicRouteIndexWhere,
} from "./publicContentVisibility";

// Breaking News is a publication type and is valid without a thematic category.
// Regular articles and collections still require an active ARTICLE category.
assert.deepEqual(getPublicPublishedArticleWhere(), {
  status: "PUBLISHED",
  AND: [{
    OR: [
      { publicationType: "BREAKING_NEWS" },
      { category: { publicationType: "ARTICLE", isActive: true, archivedAt: null } },
    ],
  }],
});

assert.deepEqual(getPublicPageDetailWhere(), {
  status: "PUBLISHED",
  visibility: { in: ["PUBLIC", "UNLISTED"] },
});

assert.deepEqual(getPublicPageIndexWhere(), {
  status: "PUBLISHED",
  visibility: "PUBLIC",
});

assert.deepEqual(getPublicRouteDetailWhere(), {
  status: "PUBLISHED",
  visibility: { in: ["PUBLIC", "UNLISTED"] },
});

assert.deepEqual(getPublicRouteIndexWhere(), {
  status: "PUBLISHED",
  visibility: "PUBLIC",
});

const place = getPublicPublishedPlaceWhere();
assert.ok(Array.isArray(place.AND));
assert.ok(
  place.AND.some(
    (part) =>
      typeof part === "object" &&
      part !== null &&
      "status" in part &&
      (part as { status?: unknown }).status === "PUBLISHED",
  ),
  "public Place visibility must require PUBLISHED",
);

const offer = getPublicPublishedOfferWhere();
assert.ok(Array.isArray(offer.AND));
assert.ok(
  offer.AND.some(
    (part) =>
      typeof part === "object" &&
      part !== null &&
      "status" in part &&
      (part as { status?: unknown }).status === "PUBLISHED",
  ),
  "public Offer visibility must require PUBLISHED",
);

const activity = getPublicActivityDetailWhere();
assert.ok(Array.isArray(activity.AND));
const serializedActivity = JSON.stringify(activity);
for (const hidden of ["DRAFT", "PENDING", "NEEDS_REVISION", "REJECTED", "ARCHIVED", "DELETED"]) {
  assert.ok(
    serializedActivity.includes(hidden),
    `public Activity visibility must exclude ${hidden}`,
  );
}

for (const status of ["DRAFT", "PENDING", "NEEDS_REVISION", "REJECTED", "ARCHIVED", "DELETED"]) {
  assert.equal(isPublicActivityDetailVisible({ status, owner: { business: null } }), false);
}
for (const status of ["PUBLISHED", "PENDING_UPDATE"]) {
  assert.equal(isPublicActivityDetailVisible({ status, owner: { business: null } }), true);
  assert.equal(isPublicActivityDetailVisible({ status, owner: { business: { operationalStatus: "ACTIVE" } } }), true);
  assert.equal(isPublicActivityDetailVisible({ status, owner: { business: { operationalStatus: "DISABLED" } } }), false);
}

// PENDING_UPDATE remains intentionally public until Event moves to revisions.
assert.ok(
  !serializedActivity.includes("PENDING_UPDATE"),
  "visibility foundation must preserve the current PENDING_UPDATE live behavior",
);

const now = new Date("2026-09-04T12:00:00.000Z");
const notExpired = getActivityNotExpiredForPublicWhere(now);
assert.deepEqual(
  notExpired,
  {
    OR: [
      { nextOccurrenceAt: { gte: now } },
      { sessions: { some: { startsAt: { gte: now }, withdrawnAt: null } } },
      {
        AND: [
          { nextOccurrenceAt: null },
          {
            scheduleMode: {
              in: [
                ScheduleMode.ALWAYS,
                ScheduleMode.ON_DEMAND,
                ScheduleMode.RECURRING,
              ],
            },
          },
        ],
      },
    ],
  },
  "public Activity expiry fallback must keep one future-active-session predicate plus the long-lived schedule fallback",
);

const serializedNotExpired = JSON.stringify(notExpired);
assert.equal(
  serializedNotExpired.match(/\"sessions\"/g)?.length ?? 0,
  1,
  "public Activity expiry predicate must not emit duplicate future-session relation checks",
);
assert.ok(
  serializedNotExpired.includes('"withdrawnAt":null'),
  "public Activity expiry fallback must not treat withdrawn source sessions as future availability",
);

console.log("✅ publicContentVisibility.test.ts — all assertions passed");

// Redirects must not expose canonical paths for non-public places.
for (const [path, expected] of [
  ["src/app/(public)/places/[slug]/page.tsx", 1],
  // Moved and renamed places redirect through getPublicPlaceRedirectPath.
  ["src/app/(public)/[city]/places/[slug]/page.tsx", 1],
  ["src/lib/slug/placeSlugService.ts", 1],
  ["src/app/api/places/[id]/reviews/route.ts", 1],
] as const) {
  const source = readFileSync(path, "utf8");
  assert.ok((source.match(/\.\.\.getPublicPublishedPlaceWhere\(\)/g) ?? []).length >= expected, path);
}

// Both generateMetadata and the page body follow a moved place to its own city.
assert.equal(
  readFileSync("src/app/(public)/[city]/places/[slug]/page.tsx", "utf8").match(/await getPublicPlaceRedirectPath\(/g)?.length,
  3,
);
