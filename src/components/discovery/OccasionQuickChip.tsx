"use client";

import Link from "next/link";
import { cn } from "@/lib/utils";
import {
  SECTION_NAV_CHIP_HEIGHT,
  SECTION_NAV_CHIP_HORIZONTAL_PADDING,
} from "@/components/ui/sectionChipStyles";
import styles from "./OccasionQuickChip.module.css";

type OccasionQuickChipProps = {
  slug: string;
  label: string;
  active?: boolean;
  className?: string;
} & (
  | { href: string; onClick?: never }
  | { href?: never; onClick: () => void }
);

/**
 * One presentation for seasonal occasion chips on the city home and event
 * listing. Only the action differs: home navigates, listing toggles a filter.
 * Geometry and font weight match adjacent quick filters on both surfaces.
 */
export function OccasionQuickChip({ slug, label, active = false, className, ...action }: OccasionQuickChipProps) {
  const chipClassName = cn(
    "relative isolate inline-flex shrink-0 items-center justify-center rounded-full border",
    SECTION_NAV_CHIP_HEIGHT,
    SECTION_NAV_CHIP_HORIZONTAL_PADDING,
    "whitespace-nowrap text-sm font-medium leading-none transition-colors",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
    active
      ? "border-primary bg-primary text-primary-foreground hover:bg-primary/90"
      : "border-border bg-background text-foreground hover:border-primary/50 hover:bg-muted",
    slug === "new-year" && styles.animated,
    className,
  );
  const content = <span className="relative z-10 whitespace-nowrap">{label}</span>;

  if (action.href !== undefined) {
    return <Link href={action.href} className={chipClassName} aria-current={active ? "page" : undefined}>{content}</Link>;
  }

  return (
    <button
      type="button"
      className={chipClassName}
      aria-pressed={active}
      onClick={action.onClick}
    >
      {content}
    </button>
  );
}
