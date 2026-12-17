import { z } from "zod";
import { addonSelectionsSchema } from "./packageAddonConfiguration";

const money = z.string().regex(/^\d{1,12}\.\d{2}$/);
const duration = z.number().int().nonnegative();
export const packageAddonRevisionSchema = z.string().regex(/^[0-9a-f]{64}$/);
export const packageAddonUpdateSchema = z.object({
  packageId: z.string().min(1).max(128), revision: packageAddonRevisionSchema.nullable(),
  selections: addonSelectionsSchema,
}).strict().refine(value => !value.selections.length || value.revision !== null,
  "Укажите версию условий дополнений");
export type PackageAddonUpdate = z.infer<typeof packageAddonUpdateSchema>;

export const packageAddonSnapshotSchema = z.object({
  packageId: z.string().min(1), revision: packageAddonRevisionSchema,
  baseDurationMinutes: duration.nullable(),
  lines: z.array(z.object({
    addonId: z.string(), title: z.string(), category: z.string(), quantity: z.number().int().min(1).max(100),
    unitPriceByn: money.nullable(), unitDurationMinutes: duration.nullable(),
    linePriceByn: money.nullable(), lineDurationMinutes: duration.nullable(),
  }).strict()).min(1).max(30),
  knownPriceByn: money, totalPriceByn: money.nullable(), unknownPriceCount: z.number().int().nonnegative(),
  knownDurationMinutes: duration, totalDurationMinutes: duration.nullable(), unknownDurationCount: z.number().int().nonnegative(),
}).strict();
export type PackageAddonSnapshot = z.infer<typeof packageAddonSnapshotSchema>;

export function readPackageAddonSnapshot(value: unknown): PackageAddonSnapshot | null {
  const result = packageAddonSnapshotSchema.safeParse(value);
  return result.success ? result.data : null;
}
export function minimumPackageMinutes(value: PackageAddonSnapshot): number {
  return (value.baseDurationMinutes ?? 0) + value.knownDurationMinutes;
}
