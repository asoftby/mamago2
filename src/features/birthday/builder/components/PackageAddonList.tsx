"use client";

import { Button } from "@/components/ui/button";
import { addonPriceLabel, setAddonQuantity, type AddonSelection, type PublicPackageAddon } from "../lib/packageAddons";

type Props = {
  addons: readonly PublicPackageAddon[];
  selections: readonly AddonSelection[];
  disabled: boolean;
  onChange: (selections: AddonSelection[]) => void;
};

/**
 * Optional services of the chosen package (UI-2). Renders nothing until the server
 * publishes add-ons; the total comes from the shared priceAndDuration (S-5).
 */
export function PackageAddonList({ addons, selections, disabled, onChange }: Props) {
  if (addons.length === 0) return null;
  return <section className="space-y-3" aria-label="Дополнения к пакету">
    <h3 className="font-semibold">Дополнения к пакету</h3>
    <ul className="space-y-3">
      {addons.map(addon => {
        const quantity = selections.find(selection => selection.addonId === addon.id)?.quantity ?? 0;
        const change = (next: number) => onChange(setAddonQuantity(selections, addon, next));
        return <li key={addon.id} className="space-y-2 rounded-xl border p-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="min-w-0 break-words font-medium">{addon.title}</span>
            <span className="text-sm">{addonPriceLabel(addon.priceDeltaByn)}{addon.maxQuantity > 1 ? " за 1" : ""}</span>
          </div>
          <p className="text-sm text-muted-foreground">{addon.durationMinutes === null ? "Длительность по согласованию" : addon.durationMinutes === 0 ? "Без дополнительного времени" : "+" + addon.durationMinutes + " мин за 1"}</p>
          {quantity === 0
            ? <Button type="button" variant="outline" disabled={disabled} aria-label={"Добавить: " + addon.title}
              onClick={() => change(1)}>Добавить</Button>
            : addon.maxQuantity === 1
              ? <Button type="button" variant="ghost" disabled={disabled} aria-label={"Убрать: " + addon.title}
                onClick={() => change(0)}>Убрать</Button>
              : <div className="flex items-center gap-3">
                <Button type="button" variant="outline" disabled={disabled} aria-label={"Меньше: " + addon.title}
                  onClick={() => change(quantity - 1)}>−</Button>
                <span aria-live="polite">{quantity}</span>
                <Button type="button" variant="outline" disabled={disabled || quantity >= addon.maxQuantity}
                  aria-label={"Больше: " + addon.title} onClick={() => change(quantity + 1)}>+</Button>
              </div>}
        </li>;
      })}
    </ul>
  </section>;
}
