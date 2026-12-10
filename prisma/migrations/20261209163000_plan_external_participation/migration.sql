CREATE TABLE "PlanExternalParticipation" (
  "planItemId" TEXT PRIMARY KEY REFERENCES "PlanItem"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "occurrenceKey" TEXT NOT NULL,
  "kind" TEXT NOT NULL CHECK ("kind" IN ('ticket', 'registration')),
  "actorUserId" TEXT REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "confirmedAt" TIMESTAMP(3),
  "promptDueAt" TIMESTAMP(3),
  "notificationId" TEXT
);
CREATE INDEX "PlanExternalParticipation_promptDueAt_idx" ON "PlanExternalParticipation"("promptDueAt");
CREATE INDEX "PlanExternalParticipation_actorUserId_idx" ON "PlanExternalParticipation"("actorUserId");
-- Only unanswered external-participation questions are periodically reviewed.
CREATE INDEX "Notification_external_participation_pending_idx" ON "Notification" ("updatedAt", id)
WHERE type = 'REMINDER' AND "entityType" = 'PLAN_ITEM'
  AND metadata->>'externalParticipation' IN ('ticket', 'registration')
  AND metadata->>'answer' IS NULL AND "entityId" IS NOT NULL;
