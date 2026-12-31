-- PRO is sold for a year or for three months (59 BYN a month). The monthly plan is no longer offered.
-- The term length lives in src/lib/billing/proTerms.ts; "interval" has no three-month value.
INSERT INTO "Plan" (
  "id", "code", "name", "description", "price", "currency", "interval",
  "maxPlaces", "maxOffers", "maxEvents", "storiesPerMonth",
  "hasPriorityBoost", "hasLeadAccess", "hasAnalytics", "isActive", "isVisible", "createdAt", "updatedAt"
) VALUES
  ('plan_business_pro_quarter', 'business_pro_quarter', 'mamaGo PRO на 3 месяца', 'Доступ к возможностям PRO на 3 месяца', 177.00, 'BYN', 'MONTH',
   0, 0, 0, 0, false, false, true, true, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("code") DO NOTHING;

UPDATE "Plan" SET "isVisible" = false, "updatedAt" = CURRENT_TIMESTAMP WHERE "code" = 'business_pro';
