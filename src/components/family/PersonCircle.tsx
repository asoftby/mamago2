import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Круг участника семьи — один на главной и в «Мой план». */

/** Circle colours of family members, in row order. */
export const PERSONA_TINTS = [
  { background: "#DBE8DC", color: "#245239" },
  { background: "#FFE0C9", color: "#A84A22" },
  { background: "#D3E4E6", color: "#1D4552" },
  { background: "#F7E3B0", color: "#6B4A08" },
] as const;

export const personItemClass = (size: "md" | "sm", selected = false) =>
  cn(
    "flex shrink-0 flex-col items-center rounded-2xl font-medium outline-none focus-visible:ring-2 focus-visible:ring-[#EF8759]",
    size === "md" ? "gap-2.5 text-sm" : "gap-2 text-[13px]",
    selected && "text-[#A84A22]",
  );

export function PersonCircle({ size = "md", selected = false, tint, avatarUrl, className, children }: {
  size?: "md" | "sm";
  selected?: boolean;
  /** Номер участника в семье задаёт цвет; без номера цвет задаёт className. */
  tint?: number;
  avatarUrl?: string | null;
  className?: string;
  /** Буква или значок, когда фото нет. */
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "flex items-center justify-center overflow-hidden rounded-full font-semibold",
        size === "md" ? "h-[51px] w-[51px] text-[21px]" : "h-11 w-11 text-[18px]",
        selected && "shadow-[0_0_0_3px_#fff,0_0_0_5px_#EF8759]",
        className,
      )}
      style={tint === undefined ? undefined : PERSONA_TINTS[tint % PERSONA_TINTS.length]}
    >
      {avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={avatarUrl} alt="" className="h-full w-full object-cover" />
      ) : (
        children
      )}
    </span>
  );
}
