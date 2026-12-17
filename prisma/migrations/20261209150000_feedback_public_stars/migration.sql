-- Expand only: historical comments remain without public consent or stars.
ALTER TABLE "FeedbackReview" ADD COLUMN "rating" INTEGER,
  ADD COLUMN "publicationConsentAt" TIMESTAMP(3),
  ADD COLUMN "rejectionReason" TEXT;
ALTER TABLE "FeedbackReview" ADD CONSTRAINT "FeedbackReview_rating_range_check"
  CHECK ("rating" IS NULL OR "rating" BETWEEN 1 AND 5);

ALTER TABLE "FeedbackReview" ADD COLUMN "publicTargetType" "FeedbackTargetType", ADD COLUMN "publicTargetId" TEXT;
ALTER TABLE "FeedbackReview" ADD CONSTRAINT "FeedbackReview_public_fields_check" CHECK (
  "publicationConsentAt" IS NULL OR ("rating" IS NOT NULL AND "phoneVerifiedAt" IS NOT NULL AND "publicTargetType" IS NOT NULL AND "publicTargetType" IN ('EVENT','PLACE','OFFER') AND "publicTargetId" IS NOT NULL)
);
CREATE INDEX "FeedbackReview_publicTargetType_publicTargetId_status_idx" ON "FeedbackReview"("publicTargetType", "publicTargetId", "status");
CREATE TABLE "FeedbackPublicRatingSummary" (
  "targetType" "FeedbackTargetType" NOT NULL,
  "targetId" TEXT NOT NULL,
  "count" INTEGER NOT NULL DEFAULT 0,
  "sum" INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY ("targetType", "targetId"),
  CHECK ("count" >= 0 AND "sum" >= "count" AND "sum" <= 5::bigint * "count")
);
-- Validate denormalized target against the immutable reaction identity on writes.
CREATE FUNCTION mamago_review_target_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."publicationConsentAt" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "FeedbackReaction" r WHERE r.id = NEW."reactionId" AND r."targetType" = NEW."publicTargetType" AND r."targetId" = NEW."publicTargetId" AND r."occurrenceKey" = 'public-review' AND r."userId" IS NOT NULL
  ) THEN RAISE EXCEPTION 'Invalid public review target'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER mamago_review_target_guard BEFORE INSERT OR UPDATE ON "FeedbackReview" FOR EACH ROW EXECUTE FUNCTION mamago_review_target_guard();
-- Delta counters use row locks; deleting the author's reaction cascades to the review,
-- whose OLD target survives the cascade. No recounts or reads over the review corpus.
CREATE FUNCTION mamago_review_summary_delta() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE old_public boolean := false; new_public boolean := false;
BEGIN
  IF TG_OP <> 'INSERT' THEN old_public := OLD.status = 'PUBLISHED' AND OLD."publicationConsentAt" IS NOT NULL; END IF;
  IF TG_OP <> 'DELETE' THEN new_public := NEW.status = 'PUBLISHED' AND NEW."publicationConsentAt" IS NOT NULL; END IF;
  IF old_public AND new_public THEN
    IF OLD."publicTargetType" = NEW."publicTargetType" AND OLD."publicTargetId" = NEW."publicTargetId" AND OLD.rating = NEW.rating THEN RETURN NEW; END IF;
  END IF;
  IF old_public THEN
    UPDATE "FeedbackPublicRatingSummary" SET "count" = "count" - 1, "sum" = "sum" - OLD.rating WHERE "targetType" = OLD."publicTargetType" AND "targetId" = OLD."publicTargetId";
    IF NOT FOUND THEN RAISE EXCEPTION 'Missing rating summary'; END IF;
  END IF;
  IF new_public THEN
    INSERT INTO "FeedbackPublicRatingSummary" ("targetType", "targetId", "count", "sum") VALUES (NEW."publicTargetType", NEW."publicTargetId", 1, NEW.rating)
    ON CONFLICT ("targetType", "targetId") DO UPDATE SET "count" = "FeedbackPublicRatingSummary"."count" + 1, "sum" = "FeedbackPublicRatingSummary"."sum" + EXCLUDED."sum";
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER mamago_review_summary_delta AFTER INSERT OR UPDATE OR DELETE ON "FeedbackReview" FOR EACH ROW EXECUTE FUNCTION mamago_review_summary_delta();
