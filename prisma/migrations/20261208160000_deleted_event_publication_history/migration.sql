-- Additive: retain the reporting identity when an event is hard-deleted.
CREATE TABLE "DeletedEventPublication" (
    "id" TEXT NOT NULL,
    "businessId" TEXT,
    "title" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DeletedEventPublication_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "DeletedEventPublication_businessId_deletedAt_idx"
    ON "DeletedEventPublication"("businessId", "deletedAt");
-- Indexed dependency preflight; avoids scans of all users' ideas and reoffers.
CREATE INDEX "Idea_activityId_idx" ON "Idea"("activityId");
CREATE INDEX "BookingReoffer_activityId_idx" ON "BookingReoffer"("activityId");
