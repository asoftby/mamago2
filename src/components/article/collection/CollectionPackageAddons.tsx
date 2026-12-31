"use client";

import { Switch } from "@/components/ui/switch";
import { Minus, Plus } from "@/components/icons/solar";
import { renderCurrencyText } from "@/components/icons/BelarusianRubleIcon";
import { normalizeUiCurrencyText } from "@/lib/formatters/format-price";
import type { AddonSelection } from "@/lib/birthday/packageAddonConfiguration";
import type { OfferPageData } from "@/lib/offer/offerPageTypes";

type Addon = NonNullable<OfferPageData["packageComposition"]>["addons"][number];

const STEP = "flex size-9 items-center justify-center rounded-full bg-[#F6F1E9] disabled:opacity-40";

/** «Можно добавить»: переключатели, а если разрешено несколько штук — ещё и счётчик. */
export function CollectionPackageAddons({ addons, selections, onChange }: {
  addons: Addon[];
  selections: AddonSelection[];
  /** Без обработчика список только для чтения. */
  onChange?: (next: AddonSelection[]) => void;
}) {
  const set = (addonId: string, quantity: number) =>
    onChange?.([...selections.filter((s) => s.addonId !== addonId), ...(quantity > 0 ? [{ addonId, quantity }] : [])]);
  return (
    <div>
      <p className="!m-0 text-base font-semibold">Можно добавить</p>
      <ul className="!m-0 !list-none divide-y divide-[#ECE6DD] !p-0">
        {addons.map((addon) => {
          const quantity = selections.find((s) => s.addonId === addon.id)?.quantity ?? 0;
          const max = addon.maxQuantity ?? 1;
          return (
            <li key={addon.id} className="!m-0 flex min-h-14 !list-none items-center gap-3 py-2 !pl-0">
              {onChange ? (
                <Switch id={`addon-${addon.id}`} checked={quantity > 0} onCheckedChange={(on) => set(addon.id, on ? 1 : 0)}
                  className="data-[state=checked]:bg-[#E86A3A] data-[state=unchecked]:bg-[#E3DCD1]" />
              ) : null}
              <label htmlFor={`addon-${addon.id}`} className="min-w-0 flex-1 text-[15px]">
                {addon.title}
                {addon.priceDeltaLabel ? (
                  <span className="block text-sm text-[#6F675F]">{renderCurrencyText(normalizeUiCurrencyText(addon.priceDeltaLabel), { iconSize: "sm" })}</span>
                ) : null}
              </label>
              {onChange && quantity > 0 && max > 1 ? (
                <span className="flex items-center gap-2">
                  <button type="button" aria-label={`Меньше: ${addon.title}`} onClick={() => set(addon.id, quantity - 1)} className={STEP}><Minus className="size-4" /></button>
                  <span className="min-w-4 text-center text-[15px] font-semibold">{quantity}</span>
                  <button type="button" aria-label={`Больше: ${addon.title}`} disabled={quantity >= max} onClick={() => set(addon.id, quantity + 1)} className={STEP}><Plus className="size-4" /></button>
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
