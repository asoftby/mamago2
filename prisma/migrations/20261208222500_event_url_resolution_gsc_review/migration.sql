ALTER TABLE "DeletedEventUrl" ADD COLUMN "replacementActivityId" TEXT;
CREATE INDEX "DeletedEventUrl_replacementActivityId_idx" ON "DeletedEventUrl"("replacementActivityId");
CREATE TABLE "EventSeoDeletionReview" (
  "activityId" TEXT PRIMARY KEY,
  "property" TEXT NOT NULL,
  "addressHash" TEXT NOT NULL,
  "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "startDate" TEXT NOT NULL,
  "endDate" TEXT NOT NULL,
  "clicks" DOUBLE PRECISION NOT NULL,
  "impressions" DOUBLE PRECISION NOT NULL,
  "trafficApprovedBy" TEXT,
  "trafficApprovalReason" TEXT
);
ALTER TABLE "EventSeoArchive" ADD COLUMN "verifiedArchiveBy" TEXT, ADD COLUMN "verificationEvidence" TEXT;
CREATE TABLE "EventConsolidation" (
  "sourceActivityId" TEXT PRIMARY KEY,
  "targetActivityId" TEXT NOT NULL,
  "reviewedByUserId" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "EventConsolidation_targetActivityId_idx" ON "EventConsolidation"("targetActivityId");
