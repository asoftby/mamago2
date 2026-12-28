"use client";

import { MobileOverlayPrimaryAction } from "@/components/mobile/MobileOverlayPrimaryAction";
import { MobileOverlayResetAction } from "@/components/mobile/MobileOverlayResetAction";
import { Button } from "@/components/ui/button";
import type { StarIcon } from "@/components/icons/solar";
import { filterTileClass } from "./filterStyles";

/** Sections of the filter window: a divider and one heading style. */
export const FILTER_SECTIONS_CLASS = "pb-1 [&>fieldset]:border-b [&>fieldset]:border-[#141210]/10 [&>fieldset]:py-6 [&>fieldset:last-of-type]:border-b-0 [&_legend]:float-left [&_legend]:mb-3.5 [&_legend]:w-full [&_legend]:text-[21px] [&_legend]:font-semibold [&_legend]:tracking-[-0.015em] [&_legend+*]:clear-left";

export type FilterTile = { key: string; label: string; Icon: typeof StarIcon; active: boolean; onClick: () => void };

/** «Что»: two columns of icon tiles. */
export function FilterTiles({ items }: { items: FilterTile[] }) {
  return (
    <div className="grid grid-cols-2 gap-2.5">
      {items.map(({ key, label, Icon, active, onClick }) => (
        <button key={key} type="button" aria-pressed={active} className={filterTileClass(active)} onClick={onClick}>
          <Icon className="h-7 w-7" />
          {label}
        </button>
      ))}
    </div>
  );
}

/** «Сбросить» and «Показать …» pinned under the filters. */
export function FilterFooter({ applyLabel, onApply, onReset }: { applyLabel: string; onApply?: () => void; onReset: () => void }) {
  return (
    <div className="fixed bottom-0 left-0 right-0 z-20 flex items-center justify-between gap-4 border-t border-[#141210]/10 bg-white px-6 pt-3.5 pb-[max(1.5rem,env(safe-area-inset-bottom))] lg:sticky lg:-mx-5 lg:mb-0 lg:px-5 lg:pb-4 lg:pt-4">
      <MobileOverlayResetAction
        className="min-h-12 rounded-none px-0 py-0 text-[16px] font-semibold text-[#141210] underline hover:bg-transparent hover:text-[#141210] active:bg-transparent"
        onClick={onReset}
      >
        <span className="sm:hidden">Сбросить</span>
        <span className="hidden sm:inline">Сбросить уточнения</span>
      </MobileOverlayResetAction>
      <MobileOverlayPrimaryAction className="h-14 min-w-0 rounded-full px-6 text-[17px] shadow-none lg:hidden" onClick={() => onApply?.()}>
        {applyLabel}
      </MobileOverlayPrimaryAction>
      <Button className="hidden min-h-11 rounded-full px-6 text-sm lg:inline-flex" onClick={() => onApply?.()}>
        {applyLabel}
      </Button>
    </div>
  );
}
