import { z } from "zod";

/** Explicit opt-in; absence keeps historical optional rows unavailable. */
export const PACKAGE_ADDON_MAX_QUANTITY = 100;
export const PACKAGE_ADDON_MAX_DURATION_MINUTES = 1440;
export const packageAddonConfigurationSchema = z.object({
  priceDeltaByn: z.string().regex(/^\d{1,7}(\.\d{1,2})?$/).nullable(),
  durationMinutes: z.number().int().min(1).max(PACKAGE_ADDON_MAX_DURATION_MINUTES).nullable(),
  maxQuantity: z.number().int().min(1).max(PACKAGE_ADDON_MAX_QUANTITY),
}).strict();
export type PackageAddonConfiguration = z.infer<typeof packageAddonConfigurationSchema>;

export type PublicPackageAddon = PackageAddonConfiguration & {
  id: string;
  title: string;
  category: string;
};

export const addonSelectionsSchema = z.array(z.object({
  addonId: z.string().min(1).max(128),
  quantity: z.number().int().min(1).max(PACKAGE_ADDON_MAX_QUANTITY),
}).strict()).max(30).refine(rows => new Set(rows.map(row => row.addonId)).size === rows.length,
  "Дополнения не должны повторяться");
export type AddonSelection = z.infer<typeof addonSelectionsSchema>[number];
