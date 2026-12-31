"use client";

import { money } from "../lib/money";
import { addonPriceLabel, setAddonQuantity, type AddonSelection, type PublicPackageAddon } from "../lib/packageAddons";

type Props = {
  addons: readonly PublicPackageAddon[];
  selections: readonly AddonSelection[];
  disabled: boolean;
  onChange: (selections: AddonSelection[]) => void;
};

const ROUND = "h-11 w-11 shrink-0 rounded-full bg-white text-[20px] leading-none text-[#141210] disabled:opacity-40";

/**
 * Optional services of the chosen package (UI-2). Renders nothing until the server
 * publishes add-ons; the total comes from the shared priceAndDuration (S-5).
 */
export function PackageAddonList({ addons, selections, disabled, onChange }: Props) {
  if (addons.length === 0) return null;
  return <section className="space-y-3" aria-label="Дополнения к пакету">
    <h3 className="t-section text-[#141210]">Дополнения к пакету</h3>
    <ul className="space-y-2">
      {addons.map(addon => {
        const quantity = selections.find(selection => selection.addonId === addon.id)?.quantity ?? 0;
        const change = (next: number) => onChange(setAddonQuantity(selections, addon, next));
        return <li key={addon.id} className="flex items-center gap-3 rounded-[20px] bg-[#F6F1E9] p-4">
          <div className="min-w-0 flex-1">
            <p className="m-0 break-words t-card text-[#141210]">{addon.title}</p>
            <p className="m-0 mt-1 text-[13px] text-[#6F675F]">
              {money(addonPriceLabel(addon.priceDeltaByn))}{addon.maxQuantity > 1 ? " за 1" : ""}
              {addon.durationMinutes ? " · +" + addon.durationMinutes + " мин" : ""}
            </p>
          </div>
          {quantity === 0
            ? <button type="button" className={ROUND} disabled={disabled} aria-label={"Добавить: " + addon.title}
              onClick={() => change(1)}>+</button>
            : addon.maxQuantity === 1
              ? <button type="button" className={ROUND.replace("bg-white", "bg-[#EF8759]").replace("text-[#141210]", "text-white")} disabled={disabled} aria-label={"Убрать: " + addon.title}
                onClick={() => change(0)}>✓</button>
              : <div className="flex items-center gap-3">
                <button type="button" className={ROUND} disabled={disabled} aria-label={"Меньше: " + addon.title}
                  onClick={() => change(quantity - 1)}>−</button>
                <span aria-live="polite">{quantity}</span>
                <button type="button" className={ROUND} disabled={disabled || quantity >= addon.maxQuantity}
                  aria-label={"Больше: " + addon.title} onClick={() => change(quantity + 1)}>+</button>
              </div>}
        </li>;
      })}
    </ul>
  </section>;
}
