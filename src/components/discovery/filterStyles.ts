import { cn } from "@/lib/utils";

/** Вид выбираемых кнопок в окне фильтров: пилюля и плитка. */
const choice = (active: boolean) => cn(
  "border text-[15.5px] font-medium text-[#141210] outline-none focus-visible:ring-2 focus-visible:ring-[#EF8759]",
  active ? "border-[#EF8759] bg-[#FFE8DC] shadow-[inset_0_0_0_1px_#EF8759]" : "border-[#CFC8BF] bg-white",
);

export const filterPillClass = (active: boolean) => cn(choice(active), "min-h-[46px] rounded-full px-[18px] text-sm");

export const filterTileClass = (active: boolean) =>
  cn(choice(active), "flex min-h-[92px] flex-col items-start justify-between gap-2 rounded-[18px] p-3.5 text-left leading-tight");
