-- Preserve previously published archive pages and reserve deleted public addresses.
CREATE TABLE "EventSeoArchive" (
  "activityId" TEXT PRIMARY KEY,
  "citySlug" TEXT NOT NULL,
  "cityId" TEXT,
  "slug" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "shortDesc" TEXT NOT NULL,
  "description" TEXT,
  "coverImageUrl" TEXT,
  "seoTitle" TEXT,
  "seoDescription" TEXT,
  "seoRobots" TEXT,
  "lastSessionAt" TIMESTAMP(3),
  "archivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "EventSeoArchive_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "Activity"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "EventSeoArchive_citySlug_slug_idx" ON "EventSeoArchive"("citySlug", "slug");

CREATE TABLE "DeletedEventUrl" (
  "path" TEXT PRIMARY KEY,
  "activityId" TEXT NOT NULL,
  "cityId" TEXT,
  "slug" TEXT NOT NULL,
  "deletedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "DeletedEventUrl_slug_cityId_idx" ON "DeletedEventUrl"("slug", "cityId");
CREATE INDEX "DeletedEventUrl_activityId_idx" ON "DeletedEventUrl"("activityId");
-- Deliberately no speculative backfill: ARCHIVED alone does not prove a reviewed public version.
