-- Additive: hall/resource media for the party offer wizard (cover, gallery, video links).
-- Nullable cover and empty-array defaults; existing rows keep working, no backfill.
ALTER TABLE "BookingUnit" ADD COLUMN "coverImage" TEXT;
ALTER TABLE "BookingUnit" ADD COLUMN "galleryImages" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "BookingUnit" ADD COLUMN "videoUrls" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
