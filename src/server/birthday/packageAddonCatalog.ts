import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { packageAddonConfigurationSchema, type PublicPackageAddon } from "@/lib/birthday/packageAddonConfiguration";

export const packageAddonSelect = {
  id: true, title: true, category: true, isOptional: true, priceDelta: true,
  addonMaxQuantity: true, addonDurationMinutes: true, removalPolicy: true, removalCreditByn: true,
} satisfies Prisma.PackageComponentSelect;
type Row = Prisma.PackageComponentGetPayload<{ select: typeof packageAddonSelect }>;

/** Canonical published package duration used equally by catalogue and draft validation. */
export function packageAddonBaseDuration(details: unknown): number | null {
  const raw = details && typeof details === "object" && !Array.isArray(details)
    ? (details as Record<string, unknown>).durationMinutes : null;
  return typeof raw === "number" && Number.isInteger(raw) && raw > 0 && raw <= 1440 ? raw : null;
}

/** Input is the active, moderated package component set in catalogue order. */
export function projectPackageAddons(packageId: string, currency: string, rows: readonly Row[], details: unknown): {
  packageAddons: PublicPackageAddon[]; packageAddonRevision: string | null;
} {
  const packageAddons = currency === "BYN" ? rows.flatMap((row): PublicPackageAddon[] => {
    if (!row.isOptional || row.addonMaxQuantity === null || row.removalPolicy !== null || row.removalCreditByn !== null) return [];
    const config = packageAddonConfigurationSchema.safeParse({
      priceDeltaByn: row.priceDelta?.toFixed(2) ?? null,
      durationMinutes: row.addonDurationMinutes, maxQuantity: row.addonMaxQuantity,
    });
    if (!config.success) return [];
    return [{ id: row.id, title: row.title, category: row.category, ...config.data }];
  }) : [];
  const packageAddonRevision = packageAddons.length
    ? createHash("sha256").update(JSON.stringify([packageId, packageAddonBaseDuration(details), packageAddons])).digest("hex") : null;
  return { packageAddons, packageAddonRevision };
}
