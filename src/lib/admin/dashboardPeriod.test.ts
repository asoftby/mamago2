import assert from "node:assert/strict";
import test from "node:test";
import { stripPublicDiscoverySearchParams } from "@/lib/routing/publicDiscoverySearchParams";
import { chartStep, periodLabel, resolveAdminPeriod } from "./dashboardPeriod";

const now = new Date("2026-12-28T22:30:00Z"); // 29 декабря 01:30 по Минску
const zone = "Europe/Minsk";

test("today and yesterday follow Minsk days", () => {
  assert.deepEqual(resolveAdminPeriod({}, now, zone), { period: "today", from: "2026-12-29", to: "2026-12-29" });
  assert.equal(resolveAdminPeriod({ period: "yesterday" }, now, zone).from, "2026-12-28");
});

test("last week is the previous Monday to Sunday", () => {
  assert.deepEqual(resolveAdminPeriod({ period: "lastWeek" }, now, zone), {
    period: "lastWeek", from: "2026-12-21", to: "2026-12-27",
  });
});

test("custom range is capped at today, broken input falls back to today", () => {
  assert.deepEqual(resolveAdminPeriod({ since: "2026-12-01", until: "2027-01-05" }, now, zone), {
    period: "custom", from: "2026-12-01", to: "2026-12-29",
  });
  assert.equal(resolveAdminPeriod({ since: "2026-02-31", until: "2026-03-01" }, now, zone).period, "today");
  assert.equal(resolveAdminPeriod({ since: "2027-01-01", until: "2027-01-02" }, now, zone).period, "today");
});

test("the admin proxy keeps the period in the address", () => {
  const query = "?since=2026-12-01&until=2026-12-05&period=yesterday";
  assert.equal(stripPublicDiscoverySearchParams(query), query);
});

test("dates are written out and the chart step fits the range", () => {
  assert.equal(periodLabel("2026-12-29", "2026-12-29"), "29 декабря");
  assert.equal(periodLabel("2026-12-21", "2026-12-27"), "21–27 декабря");
  assert.equal(periodLabel("2026-11-30", "2026-12-06"), "30 ноября — 6 декабря");
  assert.equal(chartStep("2026-12-29", "2026-12-29"), "hour");
  assert.equal(chartStep("2026-12-21", "2026-12-27"), "day");
  assert.equal(chartStep("2026-01-01", "2026-12-29"), "month");
});
