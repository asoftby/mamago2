import assert from "node:assert/strict";
import { calculateNativeAdQuote, type NativeAdQuoteInput } from "./nativeAdQuote";

const base: NativeAdQuoteInput = {
  days: 7,
  requestedReach: 500,
  inventory: {
    days: 7,
    estimatedReachMin: 700,
    estimatedReachMax: 1000,
    availableGuaranteedReach: 500,
  },
  tariff: { kind: "paid", kopecksPerThousandUnique: 1000 },
};

const quote = calculateNativeAdQuote(base);
assert.equal(quote.totalKopecks, 500);
assert.equal(quote.maxGuaranteedReach, 500);
assert.equal(quote.guaranteedReach, 500);
assert.equal(quote.expectedCtr, null);
assert.deepEqual(quote.estimatedReach, { min: 700, max: 1000 });
assert.equal(quote.currency, "BYN");
assert.equal(quote.estimatedReachScope, "availableAudience");

assert.throws(() => calculateNativeAdQuote({ ...base, requestedReach: 501 }));
assert.throws(() => calculateNativeAdQuote({ ...base, days: 8 }));
assert.throws(() => calculateNativeAdQuote({ ...base, requestedReach: 0 }));
assert.throws(() => calculateNativeAdQuote({ ...base, requestedReach: 1.5 }));
assert.throws(() => calculateNativeAdQuote({ ...base, days: NaN }));
assert.throws(() => calculateNativeAdQuote({
  ...base, inventory: { ...base.inventory, availableGuaranteedReach: 0 },
}));
assert.throws(() => calculateNativeAdQuote({
  ...base, inventory: { ...base.inventory, estimatedReachMin: 499 },
}));
assert.throws(() => calculateNativeAdQuote({
  ...base, inventory: { ...base.inventory, estimatedReachMax: 100 },
}));
assert.throws(() => calculateNativeAdQuote({
  ...base, tariff: { kind: "paid", kopecksPerThousandUnique: 0 },
}));
assert.throws(() => calculateNativeAdQuote({
  ...base, tariff: { kind: "paid", kopecksPerThousandUnique: Number.MAX_SAFE_INTEGER },
}));
assert.equal(calculateNativeAdQuote({
  ...base, tariff: { kind: "test" },
}).totalKopecks, 0);
assert.equal(calculateNativeAdQuote({
  ...base, requestedReach: 1, tariff: { kind: "paid", kopecksPerThousandUnique: 501 },
}).totalKopecks, 1);
assert.deepEqual(calculateNativeAdQuote({
  ...base, ctrEstimate: { minBasisPoints: 50, maxBasisPoints: 150 },
}).expectedCtr, { minBasisPoints: 50, maxBasisPoints: 150 });
assert.throws(() => calculateNativeAdQuote({
  ...base, ctrEstimate: { minBasisPoints: 200, maxBasisPoints: 100 },
}));
assert.throws(() => calculateNativeAdQuote({
  ...base, ctrEstimate: { minBasisPoints: 0, maxBasisPoints: 10_001 },
}));
console.log("nativeAdQuote tests passed");
