-- Additive journal for an explicit event occurrence operation. No live dispatch.
CREATE TYPE "EventSessionChangeKind" AS ENUM ('CANCEL', 'TRANSFER');
CREATE TYPE "EventSessionNoticePhase" AS ENUM ('BOOKING', 'PLAN', 'DONE', 'SUPERSEDED');
CREATE TABLE "EventSessionChange" (
  "id" TEXT NOT NULL,
  "activityId" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "actorUserId" TEXT NOT NULL,
  "requestKey" TEXT NOT NULL,
  "kind" "EventSessionChangeKind" NOT NULL,
  "oldSessionId" TEXT NOT NULL,
  "oldStartsAt" TIMESTAMP(3) NOT NULL,
  "oldWithdrawnAt" TIMESTAMP(3) NOT NULL,
  "newSessionId" TEXT,
  "newStartsAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "noticePhase" "EventSessionNoticePhase" NOT NULL DEFAULT 'BOOKING',
  "noticeCursor" TEXT,
  "noticeGuestCount" INTEGER NOT NULL DEFAULT 0,
  "noticeUpdatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "EventSessionChange_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "EventSessionChange_shape_check" CHECK (
    ("kind" = 'CANCEL' AND "newSessionId" IS NULL AND "newStartsAt" IS NULL)
    OR ("kind" = 'TRANSFER' AND "newSessionId" IS NOT NULL AND "newStartsAt" IS NOT NULL
      AND "newSessionId" <> "oldSessionId" AND "newStartsAt" <> "oldStartsAt")
  )
);
CREATE UNIQUE INDEX "EventSessionChange_activityId_requestKey_key" ON "EventSessionChange"("activityId", "requestKey");
CREATE INDEX "EventSessionChange_businessId_createdAt_idx" ON "EventSessionChange"("businessId", "createdAt");
CREATE INDEX "EventSessionChange_oldSessionId_createdAt_idx" ON "EventSessionChange"("oldSessionId", "createdAt");

CREATE INDEX "EventSessionChange_notice_queue_idx" ON "EventSessionChange"("noticePhase", "noticeUpdatedAt", "id");
