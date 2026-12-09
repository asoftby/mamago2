ALTER TYPE "NotificationType" ADD VALUE 'BUSINESS_CONTENT_ASSISTANT';

CREATE TABLE "BusinessContentAssistantState" (
    "businessId" TEXT NOT NULL,
    "activityCheckedAt" TIMESTAMP(3) NOT NULL,
    "nextCheckAt" TIMESTAMP(3) NOT NULL,
    "sentCount" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "BusinessContentAssistantState_pkey" PRIMARY KEY ("businessId")
);
CREATE INDEX "BusinessContentAssistantState_nextCheckAt_businessId_idx"
ON "BusinessContentAssistantState"("nextCheckAt", "businessId");
ALTER TABLE "BusinessContentAssistantState"
ADD CONSTRAINT "BusinessContentAssistantState_businessId_fkey"
FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
