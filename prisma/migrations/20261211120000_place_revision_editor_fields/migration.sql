-- Add revision-only fields. Defaults preserve the behavior of pre-existing revisions:
-- only explicitly edited category/price/FAQ data is applied during approval.
ALTER TABLE "PlaceRevision"
ADD COLUMN "primaryCategoryId" TEXT,
ADD COLUMN "subcategoryIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "categoryEdited" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "priceItems" JSONB,
ADD COLUMN "priceEdited" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "faqEdited" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "instagramEdited" BOOLEAN NOT NULL DEFAULT false;
