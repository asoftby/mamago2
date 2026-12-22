import assert from "node:assert/strict";
import test from "node:test";
import { partitionDiscoveryFeed } from "@/lib/discovery/partitionDiscoveryFeed";
import { defaultFilters } from "@/features/filters/discovery/filters.store";
import type { ActivityMock } from "@/types/activity";
import { GUEST_AUDIENCE, rankClasses, type ClassesAudience, type RankableClass } from "./classesFamilyRanking";

const now = new Date("2026-12-22T09:00:00Z");
const offer = (id: string, patch: Partial<RankableClass> = {}): RankableClass => ({
  id, isPromoted: false, isFreeBoosted: false, isPlaceless: false, agePolicy: "SPECIFIC", ageMinMonths: 60, ageMaxMonths: 84,
  interestSlugs: [], publishedAt: "2026-12-01T00:00:00.000Z", ...patch,
});
const teen = { ageMinMonths: 168, ageMaxMonths: 192 };
const unknownAge = { agePolicy: "UNKNOWN" as const, ageMinMonths: null, ageMaxMonths: null };
const family = (interestSlugs: string[] = [], birthDate: Date | null = new Date("2020-06-01T00:00:00Z")): ClassesAudience => ({
  children: [{ birthDate, birthPrecision: "DAY", interestSlugs }], ageGroups: [],
});
const ids = (offers: RankableClass[], audience: ClassesAudience) => rankClasses(offers, audience, now).map((item) => item.id);

test("a guest sees fresh classes first, whatever their age range", () => {
  assert.deepEqual(ids([offer("old"), offer("new", { ...teen, publishedAt: "2026-12-20T00:00:00.000Z" })], GUEST_AUDIENCE), ["new", "old"]);
});

test("age fit comes before interests, interests before freshness", () => {
  const offers = [
    offer("teen-music", { ...teen, interestSlugs: ["music"], publishedAt: "2026-12-21T00:00:00.000Z" }),
    offer("unknown-music", { ...unknownAge, interestSlugs: ["music"] }),
    offer("fits-new", { publishedAt: "2026-12-20T00:00:00.000Z" }),
    offer("fits-music", { interestSlugs: ["music"] }),
  ];
  assert.deepEqual(ids(offers, family(["music"])), ["fits-music", "fits-new", "unknown-music", "teen-music"]);
});

test("ranking never adds, drops or repeats a class", () => {
  const offers = Array.from({ length: 30 }, (_, i) => offer(`o${i}`, i % 3 === 0 ? teen : i % 3 === 1 ? unknownAge : {}));
  assert.deepEqual(ids(offers, family()).sort(), offers.map((item) => item.id).sort());
});

test("Boost keeps its slot among fitting classes and never lifts an unsuitable one", () => {
  const offers = [
    offer("paid-teen", { ...teen, isPromoted: true }),
    offer("paid-fits", { isPromoted: true }),
    offer("free-fits", { isFreeBoosted: true }),
    ...Array.from({ length: 6 }, (_, i) => offer(`fits${i}`, { interestSlugs: ["music"] })),
  ];
  const result = ids(offers, family(["music"]));
  assert.equal(result[0], "paid-fits");
  assert.equal(result[4], "free-fits");
  assert.equal(result.at(-1), "paid-teen");
});

test("any child who fits is enough", () => {
  const both: ClassesAudience = { ageGroups: [], children: [...family().children, { birthDate: new Date("2011-12-01T00:00:00Z"), birthPrecision: "DAY", interestSlugs: [] }] };
  assert.deepEqual(ids([offer("adult", { agePolicy: "ADULT_ONLY" }), offer("a-teen", teen), offer("b-small")], both), ["b-small", "a-teen", "adult"]);
});

test("a child without a birth date does not push classes down as unsuitable", () => {
  assert.deepEqual(ids([offer("small"), offer("teen", { ...teen, publishedAt: "2026-12-20T00:00:00.000Z" })], family([], null)), ["teen", "small"]);
});

test("ages picked in the filter replace the family's own ages", () => {
  assert.deepEqual(ids([offer("small"), offer("teen", teen)], { ...family(), ageGroups: ["14-16"] }), ["teen", "small"]);
});

test("the browser keeps the server order of classes", () => {
  const card = (id: string, engagementScore: number) => ({
    id, engagementScore, discoveryIntent: "classes", type: "CLASS_SCHEDULE", title: id, description: "", image: "", currency: "BYN", tags: [], ageFrom: 5, ageTo: 7,
  }) as ActivityMock;
  const cards = [card("organic", 0), card("boosted", 30)];
  assert.deepEqual(partitionDiscoveryFeed(defaultFilters, cards).primary.map((item) => item.id), ["organic", "boosted"]);
});

test("online-only classes without a place go after local ones of the same age fit", () => {
  const offers = [
    offer("online-music", { isPlaceless: true, interestSlugs: ["music"], publishedAt: "2026-12-21T00:00:00.000Z" }),
    offer("local"),
    offer("local-teen", { ...teen, publishedAt: "2026-12-21T00:00:00.000Z" }),
  ];
  assert.deepEqual(ids(offers, family(["music"])), ["local", "online-music", "local-teen"]);
  assert.deepEqual(ids(offers, GUEST_AUDIENCE), ["local-teen", "local", "online-music"]);
});
