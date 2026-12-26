import assert from "node:assert/strict";
import test from "node:test";
import { parseDashboardPeriod } from "./dashboardPeriod";

test("the dashboard period comes from the address and falls back to the week", () => {
  assert.deepEqual(parseDashboardPeriod({}), { period: "week", label: "за 7 дней" });
  assert.equal(parseDashboardPeriod({ period: "month" }).period, "month");
  assert.equal(parseDashboardPeriod({ period: "constructor" }).period, "week");
  assert.equal(parseDashboardPeriod({ period: "custom" }).dateRange, undefined);
  assert.equal(parseDashboardPeriod({ period: "custom", from: "2026-12-10", to: "2026-12-01" }).dateRange, undefined);
  assert.equal(parseDashboardPeriod({ period: "custom", from: "x", to: "y" }).dateRange, undefined);
});

test("a custom range covers whole Minsk days", () => {
  const { dateRange } = parseDashboardPeriod({ period: "custom", from: "2026-12-01", to: "2026-12-02" });
  assert.equal(dateRange?.start.toISOString(), "2026-11-30T21:00:00.000Z");
  assert.equal(dateRange?.end.toISOString(), "2026-12-02T20:59:59.999Z");
});
