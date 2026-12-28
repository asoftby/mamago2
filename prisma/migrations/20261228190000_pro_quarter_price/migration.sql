-- Approved price of three months of PRO. A price already changed by an administrator is kept.
UPDATE "Plan" SET "price" = 190.00, "updatedAt" = CURRENT_TIMESTAMP
WHERE "code" = 'business_pro_quarter' AND "price" = 177.00;
