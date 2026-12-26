import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { BYN_SYMBOL } from "@/lib/formatters/format-price";

interface BelarusianRubleIconProps {
  className?: string;
  size?: "default" | "sm" | "md" | "mono" | "card" | "text" | "xs" | "storyPrice" | "digit";
}

const ICON_SIZE = {
  default: { width: "0.81em", height: "1em", align: "-0.12em", translateY: undefined },
  /** Рядом с tabular-nums / font-bold (text-base) */
  text: { width: "0.60em", height: "0.75em", align: "middle", translateY: "0.025em" },
  /** Крупные суммы (text-3xl / text-4xl) */
  xs: { width: "0.5em", height: "0.62em", align: "-0.05em", translateY: undefined },
  sm: { width: "0.56em", height: "0.72em", align: "middle", translateY: "-0.03em" },
  md: { width: "0.84em", height: "1.08em", align: "baseline", translateY: undefined },
  mono: { width: "0.59em", height: "0.73em", align: "baseline", translateY: undefined },
  /** Event and offer card prices: 1px taller than the previous 12px caption glyph. */
  card: { width: "calc(0.56em + 0.78px)", height: "calc(0.72em + 1px)", align: "middle", translateY: "-0.03em" },
  /** Story modal price: same height as the price digits, sitting on their baseline. */
  storyPrice: { width: "0.58em", height: "0.72em", align: "baseline", translateY: undefined },
  /** Bold prices: cap height of the digits, stroke thickened to their weight. */
  digit: { width: "0.6em", height: "0.72em", align: "baseline", translateY: undefined },
} as const;

const BASELINE_SIZES: ReadonlySet<keyof typeof ICON_SIZE> = new Set(["text", "xs", "storyPrice", "md", "mono", "digit"]);

/**
 * Официальный графический символ белорусского рубля (BYN).
 * Path извлечён напрямую из шрифта НБРБ (nbrb.ttf, glyphname "BYN", U+E901).
 * viewBox приведён к системе координат SVG (flip Y, origin в левом верхнем углу).
 * fill-rule="evenodd" обеспечивает правильное отверстие внутри контура.
 */
export function BelarusianRubleIcon({ className, size = "default" }: BelarusianRubleIconProps) {
  const dim = ICON_SIZE[size];
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={size === "digit" ? "-24 -24 993 1218" : "0 0 945 1170"}
      aria-label="бел. руб."
      role="img"
      className={cn("inline-block", className)}
      style={{
        width: dim.width,
        height: dim.height,
        verticalAlign: dim.align,
        transform: dim.translateY ? `translateY(${dim.translateY})` : undefined,
        flexShrink: 0,
      }}
      fill="currentColor"
      stroke={size === "text" || size === "digit" ? "currentColor" : undefined}
      strokeWidth={size === "text" ? 28 : size === "digit" ? 48 : undefined}
      strokeLinejoin="round"
    >
      {/* Outer contour + inner counter (hole) extracted from nbrb.ttf glyph "BYN" */}
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M945 826Q941 973 837 1070Q733 1167 578 1170H295H166V890H0V760H166V0H816V130H295V482H578Q733 486 837 583Q941 680 945 826ZM295 759H592V891H295V1041H579Q680 1039 748 977Q815 917 818 826Q815 734 747.5 673Q680 612 579 610H437H295Z"
      />
    </svg>
  );
}

/**
 * Заменяет U+E901 (символ BYN из шрифта nbrb) на SVG-иконку в строке.
 * Безопасно работает для строк без символа — возвращает строку as-is.
 */
export function renderPriceWithIcon(
  text: string,
  options?: { iconSize?: BelarusianRubleIconProps["size"] },
): ReactNode {
  if (!text) return null;
  const parts = text.split(BYN_SYMBOL);
  if (parts.length === 1) return text;
  const iconSize = options?.iconSize ?? "default";

  return (
    <span
      className={cn(
        "inline-flex gap-[0.18em] leading-none",
        BASELINE_SIZES.has(iconSize) ? "items-baseline" : "items-center align-middle",
      )}
    >
      {parts.flatMap((part, i) => {
        const nodes: ReactNode[] = part ? [<span key={`t${i}`}>{part}</span>] : [];
        if (i < parts.length - 1) {
          nodes.push(<BelarusianRubleIcon key={`r${i}`} size={iconSize} />);
        }
        return nodes;
      })}
    </span>
  );
}

export function renderCurrencyText(
  text: string | null | undefined,
  options?: { iconSize?: BelarusianRubleIconProps["size"] },
): ReactNode {
  if (!text) return null;
  return renderPriceWithIcon(text, options);
}
