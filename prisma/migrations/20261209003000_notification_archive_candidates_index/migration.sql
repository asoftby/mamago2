-- Only read, unarchived rows can enter the hourly retention batch.
-- Concurrent creation avoids blocking ordinary notification writes on PROD.
CREATE INDEX CONCURRENTLY "Notification_archive_candidates_idx"
ON "Notification" ("createdAt", "id")
WHERE "archivedAt" IS NULL AND "readAt" IS NOT NULL;
