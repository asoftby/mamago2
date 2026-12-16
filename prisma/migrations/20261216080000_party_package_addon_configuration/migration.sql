-- Additive, nullable rollout: existing package components are unchanged.
ALTER TABLE "PackageComponent"
  ADD COLUMN "addonMaxQuantity" INTEGER,
  ADD COLUMN "addonDurationMinutes" INTEGER;

ALTER TABLE "PackageComponent"
  ADD CONSTRAINT "PackageComponent_addon_configuration_check"
  CHECK (
    ("addonMaxQuantity" IS NULL AND "addonDurationMinutes" IS NULL)
    OR (
      "isOptional" = TRUE
      AND "addonMaxQuantity" IS NOT NULL AND "addonMaxQuantity" BETWEEN 1 AND 100
      AND ("addonDurationMinutes" IS NULL OR "addonDurationMinutes" BETWEEN 0 AND 1440)
      AND ("priceDelta" IS NULL OR "priceDelta" >= 0)
      AND "removalPolicy" IS NULL AND "removalCreditByn" IS NULL
    )
  );
