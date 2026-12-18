-- Additive, no activation/backfill: existing snapshots remain ineligible.
ALTER TABLE "EmailTemplateVersion" ADD COLUMN "publishedType" "EmailTemplateType";

CREATE TABLE "EmailScenarioBinding" (
    "scenarioKey" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "EmailScenarioBinding_pkey" PRIMARY KEY ("scenarioKey")
);

CREATE INDEX "EmailScenarioBinding_versionId_idx" ON "EmailScenarioBinding"("versionId");

ALTER TABLE "EmailScenarioBinding" ADD CONSTRAINT "EmailScenarioBinding_versionId_fkey"
    FOREIGN KEY ("versionId") REFERENCES "EmailTemplateVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
