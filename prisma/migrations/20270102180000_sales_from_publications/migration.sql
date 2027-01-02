-- Who articles write about, personal claim links and «do not offer» marks for the sales section. Additive only.
-- CreateEnum
CREATE TYPE "ArticleMentionDecision" AS ENUM ('PLACE', 'LISTED', 'CLIENT', 'SKIP');

-- AlterTable
ALTER TABLE "Article" ADD COLUMN     "mentionsCheckedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "PlaceSalesState" (
    "placeId" TEXT NOT NULL,
    "token" VARCHAR(32),
    "openedAt" TIMESTAMP(3),
    "doNotOffer" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlaceSalesState_pkey" PRIMARY KEY ("placeId")
);

-- CreateTable
CREATE TABLE "ArticleMention" (
    "id" TEXT NOT NULL,
    "articleId" TEXT NOT NULL,
    "key" VARCHAR(300) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "origin" VARCHAR(16) NOT NULL,
    "phoneE164" VARCHAR(20),
    "email" VARCHAR(254),
    "website" VARCHAR(2048),
    "handle" VARCHAR(200),
    "unp" VARCHAR(9),
    "decision" "ArticleMentionDecision",
    "placeId" TEXT,
    "leadId" TEXT,
    "businessId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ArticleMention_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PlaceSalesState_token_key" ON "PlaceSalesState"("token");

-- CreateIndex
CREATE INDEX "ArticleMention_placeId_idx" ON "ArticleMention"("placeId");

-- CreateIndex
CREATE INDEX "ArticleMention_leadId_idx" ON "ArticleMention"("leadId");

-- CreateIndex
CREATE INDEX "ArticleMention_businessId_idx" ON "ArticleMention"("businessId");

-- CreateIndex
CREATE INDEX "ArticleMention_decision_idx" ON "ArticleMention"("decision");

-- CreateIndex
CREATE UNIQUE INDEX "ArticleMention_articleId_key_key" ON "ArticleMention"("articleId", "key");

-- AddForeignKey
ALTER TABLE "PlaceSalesState" ADD CONSTRAINT "PlaceSalesState_placeId_fkey" FOREIGN KEY ("placeId") REFERENCES "Place"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ArticleMention" ADD CONSTRAINT "ArticleMention_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ArticleMention" ADD CONSTRAINT "ArticleMention_placeId_fkey" FOREIGN KEY ("placeId") REFERENCES "Place"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ArticleMention" ADD CONSTRAINT "ArticleMention_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "CrmLead"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ArticleMention" ADD CONSTRAINT "ArticleMention_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE SET NULL ON UPDATE CASCADE;

