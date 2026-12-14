-- Additive. Never backfill fulfillment from an elapsed interval.
CREATE TABLE "BoostFulfillment" (
  "chargeId" TEXT PRIMARY KEY REFERENCES "BillingTransaction"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "boostId" TEXT NOT NULL UNIQUE,
  "startAt" TIMESTAMP(3) NOT NULL,
  "endAt" TIMESTAMP(3) NOT NULL,
  "activatedAt" TIMESTAMP(3),
  "checkedAt" TIMESTAMP(3) NOT NULL,
  "confirmedAt" TIMESTAMP(3),
  "blockedAt" TIMESTAMP(3),
  CHECK ("startAt" < "endAt"),
  CHECK ("confirmedAt" IS NULL OR ("activatedAt" IS NOT NULL AND "activatedAt" < "endAt"
    AND "confirmedAt" >= "endAt" AND "blockedAt" IS NULL))
);
CREATE INDEX "BoostFulfillment_confirmedAt_blockedAt_checkedAt_idx"
  ON "BoostFulfillment" ("confirmedAt", "blockedAt", "checkedAt");
CREATE INDEX "BoostFulfillment_startAt_idx" ON "BoostFulfillment" ("startAt");
