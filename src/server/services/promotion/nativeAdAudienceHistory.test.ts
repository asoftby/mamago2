import assert from "node:assert/strict";
import { test } from "node:test";
import type { PrismaClient } from "@prisma/client";
import { collectNativeAdAudienceHistory, summarizeNativeAdAudienceHistory } from "./nativeAdAudienceHistory";

test("uses four distinct windows and canonical counts without summing unique users", async () => {
  const calls: unknown[] = [];
  const prisma = {
    $queryRaw: async (query: unknown) => {
      calls.push(query);
      return [{ authenticated_visitors: BigInt(100), anonymous_only_visitors: BigInt(900),
        eligible_page_views: BigInt(2000), devices: BigInt(1000) }];
    },
  } as unknown as PrismaClient;
  const cutoff = new Date("2026-12-10T21:00:00Z");
  const history = await collectNativeAdAudienceHistory(prisma, { days: 7, completedThrough: cutoff });
  assert.equal(calls.length, 4);
  assert.equal(history.windows[0].end.toISOString(), cutoff.toISOString());
  for (let i = 0; i < history.windows.length; i++) {
    const window = history.windows[i];
    assert.equal(window.end.getTime() - window.start.getTime(), 7 * 86400000);
    assert.equal(window.visitors, 1000);
    if (i > 0) assert.equal(window.end.getTime(), history.windows[i - 1].start.getTime());
  }
  assert.deepEqual(summarizeNativeAdAudienceHistory(history.windows), {
    historicalMin: 1000, historicalMax: 1000,
  });
  await assert.rejects(collectNativeAdAudienceHistory(prisma, { days: 31, completedThrough: cutoff }));
  assert.equal(calls.length, 4);
});

test("incomplete or invalid history does not generate a range", () => {
  assert.equal(summarizeNativeAdAudienceHistory([{ visitors: 1000 }]), null);
  assert.equal(summarizeNativeAdAudienceHistory([0, 100, -1, 200].map(visitors => ({ visitors }))), null);
  assert.deepEqual(summarizeNativeAdAudienceHistory([800, 1000, 900, 0].map(visitors => ({ visitors }))), {
    historicalMin: 0, historicalMax: 1000,
  });
});
