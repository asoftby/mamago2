/** Public add-on of a published package revision (contract S-1). The server field comes with D2.1. */
export type PublicPackageAddon = {
  id: string;
  title: string;
  category: string;
  /** Decimal string; null means the price is not known yet. */
  priceDeltaByn: string | null;
  durationMinutes: number | null;
  maxQuantity: number;
};

/** Stored in the party draft (S-6). */
export type AddonSelection = { addonId: string; quantity: number };

const DECIMAL = /^\d+(\.\d{1,2})?$/;

/** Anything that does not match the contract is not offered to the parent. */
export function parsePackageAddons(value: unknown): PublicPackageAddon[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((row): PublicPackageAddon[] => {
    if (!row || typeof row !== "object") return [];
    const { id, title, category, priceDeltaByn, durationMinutes, maxQuantity } = row as Record<string, unknown>;
    if (typeof id !== "string" || !id || typeof title !== "string" || !title || typeof category !== "string") return [];
    if (!Number.isInteger(maxQuantity) || (maxQuantity as number) < 1) return [];
    return [{
      id, title, category,
      priceDeltaByn: typeof priceDeltaByn === "string" && DECIMAL.test(priceDeltaByn) ? priceDeltaByn : null,
      durationMinutes: Number.isInteger(durationMinutes) ? durationMinutes as number : null,
      maxQuantity: maxQuantity as number,
    }];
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
