-- Sales history per client: who talked, where, how it ended and when. Additive only.
CREATE TYPE "WorkActivityChannel" AS ENUM ('TELEGRAM', 'VIBER', 'EMAIL', 'INSTAGRAM', 'SMS');
CREATE TYPE "WorkActivityDirection" AS ENUM ('OUTBOUND', 'INBOUND');
CREATE TYPE "WorkActivityOutcome" AS ENUM ('AGREED', 'THINKING', 'NO_ANSWER', 'REFUSED');
CREATE TYPE "WorkLostReason" AS ENUM ('EXPENSIVE', 'NOT_NEEDED', 'OFF_SEASON', 'OTHER_PLATFORM', 'OTHER');

-- AlterTable
ALTER TABLE "CrmLead" ADD COLUMN "handle" VARCHAR(200),
ADD COLUMN "placeId" TEXT,
ADD COLUMN "unp" VARCHAR(9);

-- AlterTable
ALTER TABLE "WorkItem" ADD COLUMN "doNotContact" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "lostReason" "WorkLostReason";

-- AlterTable
ALTER TABLE "WorkActivity" ADD COLUMN "channel" "WorkActivityChannel",
ADD COLUMN "contactName" VARCHAR(200),
ADD COLUMN "direction" "WorkActivityDirection",
ADD COLUMN "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN "outcome" "WorkActivityOutcome";

-- Entries written before this column happened when they were written down.
UPDATE "WorkActivity" SET "occurredAt" = "createdAt";

-- CreateTable
CREATE TABLE "CrmContact" (
    "id" TEXT NOT NULL,
    "leadId" TEXT,
    "businessId" TEXT,
    "name" VARCHAR(200) NOT NULL,
    "role" VARCHAR(100),
    "phoneE164" VARCHAR(20),
    "email" VARCHAR(254),
    "handle" VARCHAR(200),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmContact_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CrmContact_leadId_idx" ON "CrmContact"("leadId");
CREATE INDEX "CrmContact_businessId_idx" ON "CrmContact"("businessId");
CREATE UNIQUE INDEX "CrmLead_placeId_key" ON "CrmLead"("placeId");
CREATE INDEX "WorkActivity_workItemId_occurredAt_idx" ON "WorkActivity"("workItemId", "occurredAt");
CREATE INDEX "WorkActivity_occurredAt_idx" ON "WorkActivity"("occurredAt");

-- AddForeignKey
ALTER TABLE "CrmLead" ADD CONSTRAINT "CrmLead_placeId_fkey" FOREIGN KEY ("placeId") REFERENCES "Place"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CrmContact" ADD CONSTRAINT "CrmContact_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "CrmLead"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CrmContact" ADD CONSTRAINT "CrmContact_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
