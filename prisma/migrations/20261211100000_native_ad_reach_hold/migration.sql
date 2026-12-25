CREATE TABLE "NativeAdReachHold" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "requestKey" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "holdUntil" TIMESTAMP(3) NOT NULL,
    "reach" INTEGER NOT NULL,
    "releasedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "NativeAdReachHold_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "NativeAdReachHold_valid" CHECK ("reach" > 0 AND "startsAt" < "endsAt" AND "holdUntil" <= "startsAt")
);

CREATE UNIQUE INDEX "NativeAdReachHold_businessId_requestKey_key" ON "NativeAdReachHold"("businessId", "requestKey");
CREATE INDEX "NativeAdReachHold_endsAt_holdUntil_idx" ON "NativeAdReachHold"("endsAt", "holdUntil");

ALTER TABLE "NativeAdReachHold" ADD CONSTRAINT "NativeAdReachHold_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
