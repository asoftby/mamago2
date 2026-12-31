import assert from "node:assert/strict";
import { test } from "node:test";
import { reputationScore, workingMinutes, type ReputationRequest } from "./reputation";

const at = (time: string) => new Date(`2026-12-${time}:00+03:00`);
const now = at("28T12:00");
const request = (patch: Partial<ReputationRequest>): ReputationRequest => ({
  status: "NEW", createdAt: at("20T10:00"), firstResponseAt: null, rejectedAt: null, serviceEndsAt: null, ...patch,
});

test("only working hours count towards the answer time", () => {
  assert.equal(workingMinutes(at("20T23:00"), at("21T09:30")), 30);
  assert.equal(workingMinutes(at("20T20:30"), at("21T10:00")), 90);
});

test("a full card and prompt, closed requests give the whole hundred", () => {
  const done = request({ status: "COMPLETED", firstResponseAt: at("20T10:40"), serviceEndsAt: at("22T10:00") });
  assert.deepEqual(reputationScore({ complete: 2, total: 2 }, [done], now), { score: 100, tier: "GOLD", waiting: 0, unmarked: 0 });
});

test("cards alone give their thirty points", () => {
  assert.equal(reputationScore({ complete: 1, total: 1 }, [], now).score, 30);
  assert.equal(reputationScore({ complete: 0, total: 0 }, [], now).score, 0);
});

test("a fresh or family-cancelled request costs nothing, an overdue one does", () => {
  const quickRefusal = request({ status: "REJECTED", rejectedAt: at("20T10:30") });
  const before = reputationScore({ complete: 0, total: 1 }, [quickRefusal], now).score;
  assert.equal(before, 30);
  const fresh = request({ createdAt: at("28T11:00") });
  const cancelled = request({ status: "CANCELLED" });
  assert.equal(reputationScore({ complete: 0, total: 1 }, [quickRefusal, fresh, cancelled], now).score, before);
  assert.equal(reputationScore({ complete: 0, total: 1 }, [quickRefusal, request({})], now).score, 15);
});

test("an unmarked past visit is named and earns nothing", () => {
  const visit = request({ status: "CONFIRMED", firstResponseAt: at("20T10:30"), serviceEndsAt: at("22T10:00") });
  const result = reputationScore({ complete: 0, total: 1 }, [visit], now);
  assert.deepEqual([result.score, result.unmarked], [55, 1]);
});
