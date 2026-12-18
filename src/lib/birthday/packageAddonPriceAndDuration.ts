import { addonSelectionsSchema, packageAddonConfigurationSchema, type AddonSelection, type PublicPackageAddon } from "./packageAddonConfiguration";

function cents(value: string): bigint {
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2, "0"));
}
function money(value: bigint): string {
  return String(value / BigInt(100)) + "." + String(value % BigInt(100)).padStart(2, "0");
}

export class PackageAddonSelectionError extends Error {}

/**
 * Shared exact calculation: only approved catalogue terms are inputs.
 * Unknown price or duration stays unknown; the known subtotal remains visible.
 * A line is an extra of the package owner, not a separately invited offer.
 */
export function packageAddonPriceAndDuration(
  addons: readonly PublicPackageAddon[], selections: readonly AddonSelection[],
) {
  const parsed = addonSelectionsSchema.safeParse(selections);
  if (!parsed.success) throw new PackageAddonSelectionError("Некорректное количество дополнений");
  const approved = new Map(addons.map(addon => [addon.id, addon]));
  if (approved.size !== addons.length) throw new PackageAddonSelectionError("Некорректный состав пакета");
  let knownPriceCents = BigInt(0);
  let knownDurationMinutes = 0;
  let unknownPriceCount = 0;
  let unknownDurationCount = 0;
  const lines = parsed.data.map(({ addonId, quantity }) => {
    const addon = approved.get(addonId);
    if (!addon || !packageAddonConfigurationSchema.safeParse({
      priceDeltaByn: addon.priceDeltaByn, durationMinutes: addon.durationMinutes, maxQuantity: addon.maxQuantity,
    }).success || quantity > addon.maxQuantity) {
      throw new PackageAddonSelectionError("Дополнение недоступно или превышен лимит количества");
    }
    const price = addon.priceDeltaByn === null ? null : cents(addon.priceDeltaByn) * BigInt(quantity);
    const duration = addon.durationMinutes === null ? null : addon.durationMinutes * quantity;
    if (price === null) unknownPriceCount++;
    else knownPriceCents += price;
    if (duration === null) unknownDurationCount++;
    else knownDurationMinutes += duration;
    return {
      addonId, title: addon.title, category: addon.category, quantity,
      unitPriceByn: addon.priceDeltaByn === null ? null : money(cents(addon.priceDeltaByn)), unitDurationMinutes: addon.durationMinutes,
      linePriceByn: price === null ? null : money(price), lineDurationMinutes: duration,
    };
  });
  return {
    lines,
    knownPriceByn: money(knownPriceCents), totalPriceByn: unknownPriceCount === 0 ? money(knownPriceCents) : null,
    unknownPriceCount,
    knownDurationMinutes, totalDurationMinutes: unknownDurationCount === 0 ? knownDurationMinutes : null,
    unknownDurationCount,
  };
}
