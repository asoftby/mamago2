import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { getBoostRemainingMinutes, formatBoostCountdown } from "@/lib/promotion/boostCountdown";

const read = (path: string) => readFileSync(path, "utf8");

test("Boost does not add a promotional badge to the business Event card", () => {
  const eventCard = read("src/components/business/events/EventCardHorizontal.tsx");
  assert.doesNotMatch(eventCard, />\s*Продвигается\s*</);
  assert.match(eventCard, /<PublicationPromote/);
  assert.match(read("src/components/business/shared/PublicationRow.tsx"), /<BoostLauncher/);
  assert.match(eventCard, /publicationType: "EVENT"/);
  assert.doesNotMatch(eventCard, /buildBusinessBoostHref/);
  const launcher = read("src/components/business/promotion/BoostLauncher.tsx");
  assert.match(launcher, /<Dialog open={open}/);
  assert.match(launcher, /Продвинуть за/);
  assert.match(launcher, /Поднять бесплатно на 24 часа/);
  assert.match(launcher, /data\.free\.available/);
});

test("Boost ranking remains internal to Event and Offer discovery", () => {
  for (const path of [
    "src/server/discovery/kudaDiscoveryFeed.ts",
    "src/server/discovery/classesDiscoveryFeed.ts",
  ]) {
    const feed = read(path);
    assert.match(feed, /getPublicationBoostLevel/);
    assert.doesNotMatch(feed, /Партнёрская рекомендация|Реклама/);
  }
});

test("Partner story labeling remains separate from Boost", () => {
  const viewer = read("src/features/stories/components/StoryViewerCard.tsx");
  const modal = read("src/features/stories/components/StoryModalActionCard.tsx");
  assert.match(viewer, /item\.isPromoted/);
  assert.match(modal, /item\.isPromoted/);
});

test("Unavailable Boost buttons are disabled; only live publications are offered", () => {
  const launcher = read("src/components/business/promotion/BoostLauncher.tsx");
  assert.match(launcher, /disabled={disabled}/);
  assert.match(launcher, /Нет активных публикаций для продвижения/);
  const actions = read("src/app/business/(protected)/boost/actions.ts");
  assert.match(actions, /candidates\.filter\(\(c\) => c\.eligible\)/);
  const eventCard = read("src/components/business/events/EventCardHorizontal.tsx");
  const offerCard = read("src/components/business/offers/OfferCardHorizontal.tsx");
  assert.match(eventCard, /activity\.boostDisabled === false/);
  assert.match(offerCard, /disabled={offer\.boostDisabled !== false}/);
});


test("Boost countdown uses local clock and is precise at minute boundaries", () => {
  const now = Date.parse("2026-11-17T12:00:00.000Z");
  const deadline = "2026-11-18T12:00:00.000Z";
  assert.equal(formatBoostCountdown(getBoostRemainingMinutes(deadline, now)), "24:00");
  assert.equal(formatBoostCountdown(getBoostRemainingMinutes(deadline, now + 60_000)), "23:59");
  assert.equal(formatBoostCountdown(getBoostRemainingMinutes(deadline, now + 23 * 60 * 60_000)), "01:00");
  assert.equal(formatBoostCountdown(getBoostRemainingMinutes(deadline, now + 24 * 60 * 60_000 - 1)), "00:01");
  assert.equal(formatBoostCountdown(getBoostRemainingMinutes(deadline, now + 24 * 60 * 60_000)), "00:00");
  assert.equal(getBoostRemainingMinutes(deadline, now + 26 * 60 * 60_000), 0);
  assert.equal(getBoostRemainingMinutes("invalid", now), 0);
});


test("Business event date uses the same live sessions as its temporal status", () => {
  const loader = read("src/server/services/business/businessEventsList.service.ts");
  const card = read("src/components/business/events/EventCardHorizontal.tsx");
  assert.match(loader, /upcomingSessions/);
  assert.match(loader, /withdrawnAt: null/);
  assert.match(loader, /startsAt: \{ gte: now \}/);
  assert.match(loader, /sessions\.nextSessionStart \?\? sessions\.lastSessionStart \?\? nextOccurrenceAt/);
  assert.match(card, /activity.displayOccurrenceAt \?\? activity.nextOccurrenceAt/);
  const status = read("src/lib/publication/displayStatus.ts");
  assert.match(status, /input.temporalState === "PAST" \? META.past : META.active/);
});
