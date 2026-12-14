-- Additive: editors can tell "evergreen, checked" from "never classified".
-- No backfill: existing articles stay unclassified and keep their public eligibility.
ALTER TABLE "Article" ADD COLUMN "evergreenConfirmedAt" TIMESTAMP(3);
