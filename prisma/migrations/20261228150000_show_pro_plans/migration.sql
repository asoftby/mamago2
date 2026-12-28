-- Public launch of PRO: businesses see both periods and can request an invoice.
UPDATE "Plan" SET "isVisible" = true, "updatedAt" = CURRENT_TIMESTAMP
WHERE "code" IN ('business_pro', 'business_pro_yearly');
