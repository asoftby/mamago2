import { packageAddonConfigurationSchema, type AddonSelection, type PublicPackageAddon } from "@/lib/birthday/packageAddonConfiguration";
export type { AddonSelection, PublicPackageAddon } from "@/lib/birthday/packageAddonConfiguration";
import { readPackageAddonSnapshot } from "@/lib/birthday/packageAddonSnapshot";

type CatalogueAnchor = { id: string; productType: string; packageAddonRevision?: string | null; packageAddons?: unknown };

/** A persisted choice remains explicitly clearable even without a live catalogue anchor. */
export function packageAddonReviewState(value: unknown, anchor: CatalogueAnchor | undefined, venueMode: string) {
  const snapshot = readPackageAddonSnapshot(value);
  const show = anchor?.productType === "PARTY_PACKAGE" && venueMode === "PACKAGE";
  const hasSaved = value != null;
  const addons = show ? parsePackageAddons(anchor?.packageAddons) : [];
  const stale = hasSaved && (!snapshot || !show || snapshot.packageId !== anchor?.id ||
    snapshot.revision !== anchor?.packageAddonRevision || snapshot.lines.some(line =>
      !addons.some(addon => addon.id === line.addonId && addon.maxQuantity >= line.quantity)));
  return { snapshot, show, hasSaved, stale, addons };
}

/** Anything that does not match the contract is not offered to the parent. */
export function parsePackageAddons(value: unknown): PublicPackageAddon[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.flatMap((row): PublicPackageAddon[] => {
    if (!row || typeof row !== "object") return [];
    const { id, title, category, priceDeltaByn, durationMinutes, maxQuantity } = row as Record<string, unknown>;
    if (typeof id !== "string" || !id.trim() || seen.has(id) || typeof title !== "string" || !title.trim() || typeof category !== "string" || !category.trim()) return [];
    const config = packageAddonConfigurationSchema.safeParse({ priceDeltaByn, durationMinutes, maxQuantity });
    if (!config.success) return [];
    seen.add(id);
    return [{ id, title, category, ...config.data }];
  });
}

/** An unknown price is never shown as zero. */
export function addonPriceLabel(priceDeltaByn: string | null): string {
  if (priceDeltaByn == null) return "Цена по запросу";
  const amount = Number(priceDeltaByn);
  return amount === 0 ? "Бесплатно" : "+" + amount.toLocaleString("ru-RU") + " BYN";
}

/** Whole quantity within the business limit; zero removes the add-on. */
export function setAddonQuantity(
  selections: readonly AddonSelection[], addon: Pick<PublicPackageAddon, "id" | "maxQuantity">, quantity: number,
): AddonSelection[] {
  const next = Number.isFinite(quantity) ? Math.min(Math.max(Math.trunc(quantity), 0), addon.maxQuantity) : 0;
  const rest = selections.filter(selection => selection.addonId !== addon.id);
  if (next === 0) return rest;
  const index = selections.findIndex(selection => selection.addonId === addon.id);
  const selection = { addonId: addon.id, quantity: next };
  return index < 0 ? [...rest, selection] : [...rest.slice(0, index), selection, ...rest.slice(index)];
}
