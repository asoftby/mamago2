import type { PrismaClient } from "@prisma/client";
import { computeCanonicalAudience } from "@/server/services/analytics/canonicalAudience";

/**
 * Historical traffic evidence, NOT sellable inventory.
 * Four completed, non-overlapping windows of the requested duration;
 * no summation of daily unique visitors. Only invoke from an authorized
 * server-side reporting/refresh path, never from public feed rendering.
 * City scope must be resolved and authorized by the caller.
 */
export async function collectNativeAdAudienceHistory(
  prisma: PrismaClient,
  input: { days: number; completedThrough: Date; cityId?: string },
) {
  if (!Number.isSafeInteger(input.days) || input.days < 1 || input.days > 30) {
    throw new RangeError("Invalid history duration");
  }
  const end = input.completedThrough.getTime();
  if (!Number.isFinite(end)) throw new RangeError("Invalid history cutoff");
  if (input.cityId !== undefined && !input.cityId.trim()) {
    throw new RangeError("Invalid city scope");
  }
  const durationMs = input.days * 86_400_000;
  const windows: { start: Date; end: Date; visitors: number; pageViews: number }[] = [];
  // Sequential, bounded queries to avoid a burst of expensive distinct counts.
  for (let i = 0; i < 4; i++) {
    const windowEnd = new Date(end - i * durationMs);
    const start = new Date(end - (i + 1) * durationMs);
    const counts = await computeCanonicalAudience(prisma, start, windowEnd, {
      cityId: input.cityId,
    });
    windows.push({ start, end: windowEnd, visitors: counts.visitors, pageViews: counts.pageViews });
  }
  return { days: input.days, windows };
}

/** Descriptive range only; no assumptions about ad visibility or delivery. */
export function summarizeNativeAdAudienceHistory(
  windows: readonly { visitors: number }[],
) {
  if (windows.length !== 4 || windows.some(
    ({ visitors }) => !Number.isSafeInteger(visitors) || visitors < 0,
  )) return null;
  const values = windows.map(({ visitors }) => visitors);
  return { historicalMin: Math.min(...values), historicalMax: Math.max(...values) };
}
