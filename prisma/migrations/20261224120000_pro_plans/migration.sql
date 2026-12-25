-- Approved PRO prices: 59 BYN per month, 590 BYN per year.
-- Hidden from the business cabinet until the public launch; administrators can already use them.
-- Zero limits keep the existing "unlimited" meaning. PRO gives no promotion priority.
INSERT INTO "Plan" (
  "id", "code", "name", "description", "price", "currency", "interval",
  "maxPlaces", "maxOffers", "maxEvents", "storiesPerMonth",
  "hasPriorityBoost", "hasLeadAccess", "hasAnalytics", "isActive", "isVisible", "createdAt", "updatedAt"
) VALUES
  ('plan_business_pro', 'business_pro', 'mamaGo PRO', 'Доступ к возможностям PRO на месяц', 59.00, 'BYN', 'MONTH',
   0, 0, 0, 0, false, false, true, true, false, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('plan_business_pro_yearly', 'business_pro_yearly', 'mamaGo PRO на год', 'Доступ к возможностям PRO на год', 590.00, 'BYN', 'YEAR',
   0, 0, 0, 0, false, false, true, true, false, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("code") DO NOTHING;
