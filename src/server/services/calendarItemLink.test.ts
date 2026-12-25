import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { calendarItemLink } from "./manualPlanEntry.service";

const empty = { activityId: null, articleId: null, article: null, placeId: null, planPlaceSlug: null, place: null, offerId: null, offer: null, routeId: null, planRouteSlug: null };

const place = { slug: "zoo", status: "PUBLISHED" as const, archivedAt: null, ownerBusiness: null, city: { slug: "brest" } };

assert.equal(calendarItemLink(empty), null, "a note has no link");
assert.equal(calendarItemLink({ ...empty, activityId: "e1", placeId: "p1" }), null, "an event keeps its own link");
assert.deepEqual(calendarItemLink({ ...empty, placeId: "p1", place }), { kind: "place", href: "/brest/places/zoo", published: true });
assert.deepEqual(calendarItemLink({ ...empty, placeId: "p1", place: { ...place, status: "ARCHIVED" } }), { kind: "place", href: null, published: false }, "an unpublished place gives no dead link");
assert.deepEqual(calendarItemLink({ ...empty, placeId: "p1", place: { ...place, ownerBusiness: { operationalStatus: "DISABLED" } } }), { kind: "place", href: null, published: false });
assert.deepEqual(calendarItemLink({ ...empty, planPlaceSlug: "zoo" }), { kind: "place", href: "/minsk/places/zoo", published: true });
assert.deepEqual(calendarItemLink({ ...empty, planPlaceSlug: "../admin" }), { kind: "place", href: null, published: true }, "an unsafe slug never becomes a path");
assert.deepEqual(calendarItemLink({ ...empty, articleId: "a1", article: { slug: "kuda", status: "PUBLISHED", city: null } }), { kind: "article", href: "/minsk/blog/kuda", published: true });
assert.deepEqual(calendarItemLink({ ...empty, routeId: "r1" }), { kind: "route", href: null, published: true }, "a route has no page of its own");

// The plan is one page now: what the old pop-up offered must stay reachable from it.
const read = (path: string) => readFileSync(new URL(`../../app/(public)/me/plan/${path}`, import.meta.url), "utf8");
const page = read("PlanPageClient.tsx");
assert.match(page, /headingMenu=\{dayScenario\.menu\}/, "the saved day keeps its menu");
assert.match(page, /footer=\{dayScenario\.entry\}/, "a member can build or extend the day");
assert.equal((read("GuestPlan.tsx").match(/<GuestDayScenario \/>/g) ?? []).length, 2, "a guest can build a day with and without saved entries");
assert.match(read("PlanItemCard.tsx"), /Перенести/, "an entry can be moved to another day");
const whenView = readFileSync(new URL("../../components/activity/PlanWhenView.tsx", import.meta.url), "utf8");
assert.match(whenView, /const people = !moveMode &&/, "moving keeps who goes, so it is not asked again");
assert.match(readFileSync(new URL("../../components/place/marketplace/MarketplacePlacePage.tsx", import.meta.url), "utf8"), /<LocationMap /, "a place page shows the map");

console.log("calendar item link and plan page entries: OK");
