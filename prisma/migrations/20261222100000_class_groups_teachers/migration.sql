-- Additive: structured class data (format, languages, directions, ages per group, teachers, tariff kind).
-- Nullable columns and empty-array defaults only; existing offers keep working, no backfill.
CREATE TYPE "OfferClassTariffKind" AS ENUM ('TRIAL', 'SINGLE', 'PASS');

ALTER TABLE "Offer" ADD COLUMN "classFormat" "ActivityFormat";
ALTER TABLE "Offer" ADD COLUMN "classOnlinePlatform" TEXT;
ALTER TABLE "Offer" ADD COLUMN "classLanguages" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Offer" ADD COLUMN "classDirections" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Offer" ADD COLUMN "classAgeGroups" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Offer" ADD COLUMN "classGroupProfiles" JSONB;
ALTER TABLE "Offer" ADD COLUMN "classTeachers" JSONB;

ALTER TABLE "OfferClassTariff" ADD COLUMN "kind" "OfferClassTariffKind";

CREATE TABLE "BusinessTeacher" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT,
    "experienceMonths" INTEGER,
    "photoUrl" TEXT,
    "directions" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BusinessTeacher_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "BusinessTeacher_businessId_archivedAt_idx" ON "BusinessTeacher"("businessId", "archivedAt");

ALTER TABLE "BusinessTeacher" ADD CONSTRAINT "BusinessTeacher_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
