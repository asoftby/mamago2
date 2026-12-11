import type { NativeAdReachInventory } from "./nativeAdQuote";

export interface NativeAdCapacityWindow {
  visitors: number;
  /** Measured distinct eligible visitors with a viewable ad opportunity, same scope/window. */
  eligibleUnique: number;
}
export interface NativeAdInventoryInput {
  days: number;
  /** Four complete comparable windows; missing telemetry must not be represented as measured data. */
  windows: readonly NativeAdCapacityWindow[];
  /** Configured safety reserve, in basis points. */
  reserveBasisPoints: number;
  /** Conservative capacity under shared density, frequency and pacing constraints. */
  policyCapacity: number;
  /** Outstanding overlapping commitments, conservatively counted in full. */
  committedReach: number;
}

function count(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}

/** Planning ceiling only. Never substitutes for atomic reservation or proof of delivery.
 * Inputs must share geography, audience, duration and eligible placement scope.
 * Missing evidence disables sales; no assumed conversion from traffic to ad reach.
 */
export function estimateNativeAdInventory(input: NativeAdInventoryInput): NativeAdReachInventory | null {
  const { days, windows, reserveBasisPoints, policyCapacity, committedReach } = input;
  if (!count(days) || days < 1 || days > 30 ||
      !count(reserveBasisPoints) || reserveBasisPoints < 1 || reserveBasisPoints > 10_000 ||
      !count(policyCapacity) || !count(committedReach)) {
    throw new RangeError("Invalid inventory policy");
  }
  if (windows.length !== 4 || windows.some(w =>
    !count(w.visitors) || !count(w.eligibleUnique) || w.eligibleUnique > w.visitors)) return null;

  const eligible = windows.map(w => w.eligibleUnique);
  const low = Math.min(...eligible, policyCapacity);
  const high = Math.min(Math.max(...eligible), policyCapacity);
  // Integer arithmetic: never round sellable capacity upward.
  const conservative = Number(BigInt(low) * BigInt(10_000 - reserveBasisPoints) / BigInt(10_000));
  const remaining = Math.max(0, conservative - committedReach);
  return {
    days,
    estimatedReachMin: Math.max(0, low - committedReach),
    estimatedReachMax: Math.max(0, high - committedReach),
    availableGuaranteedReach: remaining,
  };
}
