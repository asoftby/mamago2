/** Pure server-side quote calculation for Native Ads (#1235).
 * Inputs must come from trusted server inventory/analytics and tariff configuration.
 * This is NOT an inventory forecast, reservation, payment, or moderation gate.
 * An actual booking must recompute and reserve inventory atomically.
 */
export interface NativeAdReachInventory {
  days: number;
  estimatedReachMin: number;
  estimatedReachMax: number;
  /** Capacity remaining AFTER overlap, pacing, frequency, density and safety reserve. */
  availableGuaranteedReach: number;
}

export type NativeAdTariff =
  | { kind: "test" }
  | { kind: "paid"; kopecksPerThousandUnique: number };

export interface NativeAdCtrEstimate {
  /** Historical range from comparable viewable-impression cohorts, in basis points.
   * 100 basis points = 1%. Omit until analytics can support an estimate.
   */
  minBasisPoints: number;
  maxBasisPoints: number;
}

export interface NativeAdQuoteInput {
  days: number;
  requestedReach: number;
  inventory: NativeAdReachInventory;
  tariff: NativeAdTariff;
  ctrEstimate?: NativeAdCtrEstimate | null;
}

function integer(value: number, min: number, name: string): void {
  if (!Number.isSafeInteger(value) || value < min) {
    throw new RangeError(`Invalid ${name}`);
  }
}

export function calculateNativeAdQuote(input: NativeAdQuoteInput) {
  const { days, requestedReach, inventory, tariff, ctrEstimate } = input;
  integer(days, 1, "days");
  integer(requestedReach, 1, "requested reach");
  integer(inventory.days, 1, "inventory days");
  if (days !== inventory.days) throw new RangeError("Inventory period mismatch");
  integer(inventory.estimatedReachMin, 0, "estimated minimum reach");
  integer(inventory.estimatedReachMax, inventory.estimatedReachMin, "estimated maximum reach");
  integer(inventory.availableGuaranteedReach, 0, "available guaranteed reach");
  // Do not sell above the conservative estimate even if upstream capacity is higher.
  const maxGuaranteedReach = Math.min(
    inventory.estimatedReachMin,
    inventory.availableGuaranteedReach,
  );
  if (requestedReach > maxGuaranteedReach) {
    throw new RangeError("Requested reach exceeds available inventory");
  }

  let totalKopecks = 0;
  if (tariff.kind === "paid") {
    integer(tariff.kopecksPerThousandUnique, 1, "tariff");
    const numerator = requestedReach * tariff.kopecksPerThousandUnique;
    integer(numerator, 1, "price numerator");
    // Round up once, at the campaign level. Never round each day separately.
    totalKopecks = Math.ceil(numerator / 1000);
    integer(totalKopecks, 1, "total price");
    // Keep within the billing service's current maximum (1,000,000 BYN).
    if (totalKopecks > 100_000_000) throw new RangeError("Price exceeds billing limit");
  } else if (tariff.kind !== "test") {
    throw new RangeError("Unknown tariff kind");
  }

  // Campaign reach must not be confused with the total available audience.
  // Delivery targets stop at the purchased reach; inventory range is a separate field.
  let expectedCtr: NativeAdCtrEstimate | null = null;
  if (ctrEstimate != null) {
    integer(ctrEstimate.minBasisPoints, 0, "minimum CTR");
    integer(ctrEstimate.maxBasisPoints, ctrEstimate.minBasisPoints, "maximum CTR");
    if (ctrEstimate.maxBasisPoints > 10_000) throw new RangeError("CTR exceeds 100%");
    expectedCtr = {
      minBasisPoints: ctrEstimate.minBasisPoints,
      maxBasisPoints: ctrEstimate.maxBasisPoints,
    };
  }

  return {
    days,
    guaranteedReach: requestedReach,
    maxGuaranteedReach,
    estimatedReach: { min: inventory.estimatedReachMin, max: inventory.estimatedReachMax },
    // Explicitly identify the range as inventory, not promised campaign delivery.
    estimatedReachScope: "availableAudience" as const,
    expectedCtr,
    totalKopecks,
    currency: "BYN" as const,
    tariff: tariff.kind === "paid"
      ? { kind: tariff.kind, kopecksPerThousandUnique: tariff.kopecksPerThousandUnique }
      : { kind: tariff.kind },
  };
}
