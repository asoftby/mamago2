import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { composePromotedCards } from "../../lib/discovery/promotionComposition";
import { eventAvailabilityCoefficient, eventTemporalScore, KUDA_DEFAULT_HORIZON_DAYS, KUDA_SEASONAL_HORIZON_DAYS } from "./eventTemporalRanking";

const now = new Date("2026-10-21T09:00:00.000Z");
const at = (day: number) => new Date(now.getTime() + day * 86_400_000);
const score = (days: number[], rankStart = now, rankEnd?: Date, seasonal = false) => {
  const future = days.filter(day => day >= 0).sort((a, b) => a - b);
  return eventTemporalScore({
    now, rankStart, rankEnd, seasonal, nextOccurrenceAt: null,
    availability: future.length ? {
      remainingDays: new Set(future).size,
      lastOccurrenceAt: at(future[future.length - 1]!),
      nextOccurrenceAt: future.map(at).find(date => date >= rankStart && (!rankEnd || date < rankEnd)) ?? null,
    } : null,
  });
};

describe("eventTemporalScore", () => {
  it("uses decreasing availability coefficients", () => {
    assert.deepEqual([1, 2, 3, 4, 7, 8, 14, 15, 30, 31].map(n => eventAvailabilityCoefficient(n)),
      [1, .9, .9, .75, .75, .6, .6, .45, .45, .3]);
    assert.equal(eventAvailabilityCoefficient(null), .6);
    assert.equal(eventAvailabilityCoefficient(1, true), .2);
  });
  it("prioritizes one-off tomorrow over daily long-running events even with engagement", () => {
    const one = score([1]);
    const long = score(Array.from({ length: 14 }, (_, i) => i + 1));
    assert.ok(one > long + 12);
    const cards = [{ id: "one", score: one }, { id: "long", score: long, isPromoted: true }];
    assert.deepEqual(composePromotedCards(cards, card => String(Math.floor(card.score / 10))).map(card => card.id), ["one", "long"]);
  });
  it("raises events about to end and preserves remaining-day scarcity", () => {
    assert.ok(score([1, 2]) > score([1, 5, 10]));
    assert.ok(score([1]) > score([1, 2]));
  });
  it("does not turn a month-long event into a one-off in a one-day date filter", () => {
    const days = Array.from({ length: 30 }, (_, i) => i + 1);
    assert.ok(score([1], at(1), at(2)) > score(days, at(1), at(2)) + 12);
    assert.equal(score(days, at(1), at(2)), score(days, at(1)));
  });
  it("counts past sessions neither as opportunities nor as ending dates", () => {
    assert.equal(score([-4, -1]), 5);
    assert.equal(score([-4, -1, 1]), score([1]));
  });
  it("does not invent one-day scarcity for a legacy next occurrence without sessions", () => {
    const fallback = eventTemporalScore({ now, nextOccurrenceAt: at(1), availability: null });
    assert.ok(fallback > 5);
    assert.ok(fallback < score([1]));
  });
  it("does not use a cached date if confirmed sessions are outside the selected window", () => {
    assert.equal(eventTemporalScore({
      now, rankStart: at(1), rankEnd: at(2), nextOccurrenceAt: at(1),
      availability: { remainingDays: 2, lastOccurrenceAt: at(4), nextOccurrenceAt: null },
    }), 5);
  });
  it("keeps open-ended events below dated events", () => {
    assert.ok(eventTemporalScore({ now, nextOccurrenceAt: at(1), availability: null, openEnded: true }) < score([1]));
  });
  it("uses the 45-day default and 90-day seasonal planning horizons", () => {
    assert.equal(KUDA_DEFAULT_HORIZON_DAYS, 45);
    assert.equal(KUDA_SEASONAL_HORIZON_DAYS, 90);
    assert.ok(score([30]) > score([44]));
    assert.ok(score([44]) > score([70]));
  });
  it("keeps seasonal events discoverable without outranking nearby events", () => {
    assert.ok(score([65], now, undefined, true) > score([65]));
    assert.ok(score([1]) > score([65], now, undefined, true));
  });
  it("remains bounded", () => assert.ok(score([0]) <= 100));
});
