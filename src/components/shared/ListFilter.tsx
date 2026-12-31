import type { ComponentType, ReactNode, SVGProps } from "react";
import { SortIcon } from "@/components/icons/solar";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { cn } from "@/lib/utils";

/** Отбор списка: круглая кнопка, окно снизу и чипы в нём. Выбранный отбор отмечен точкой, как в «Куда пойти». */
export function filterChipClass(active: boolean) {
  return cn(
    "min-h-11 rounded-full px-4 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-[#EF8759]",
    active ? "bg-[#141210] text-white" : "bg-[#F6F1E9] text-[#141210]",
  );
}

export function FilterButton({ label, active, onClick, icon: Icon = SortIcon, dotClassName = "bg-[#EF8759]" }: {
  label: string;
  active: boolean;
  onClick: () => void;
  icon?: ComponentType<SVGProps<SVGSVGElement>>;
  /** В кабинете бизнеса точка синяя. */
  dotClassName?: string;
}) {
  return (
    <button type="button" onClick={onClick} aria-haspopup="dialog" aria-label={label}
      className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#F6F1E9] text-[#141210] outline-none focus-visible:ring-2 focus-visible:ring-[#EF8759]">
      <Icon className="h-5 w-5" />
      {active ? <span aria-hidden className={cn("absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-white", dotClassName)} /> : null}
    </button>
  );
}

export function FilterSheet({ open, onOpenChange, title = "Что показать", children }: { open: boolean; onOpenChange: (open: boolean) => void; title?: string; children: ReactNode }) {
  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title={title} height="auto">
      <div className="space-y-3 px-5 pb-6 pt-2">{children}</div>
    </BottomSheet>
  );
}
