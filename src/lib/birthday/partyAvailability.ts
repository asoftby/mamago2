/** The catalog preview is advisory; the final confirmation still rechecks availability. */
export const PARTY_PREVIEW_BATCH_SIZE = 12;
export const PARTY_PREVIEW_INTERVAL_MS = 3_000;
export type PartyAvailability = "AVAILABLE" | "UNAVAILABLE" | "UNKNOWN";

export function nextPartyPreviewBatch(visibleIds: Iterable<string>, completed: Pick<ReadonlySet<string>, "has">): string[] {
  return [...new Set(visibleIds)].filter(id => !completed.has(id)).slice(0, PARTY_PREVIEW_BATCH_SIZE);
}
