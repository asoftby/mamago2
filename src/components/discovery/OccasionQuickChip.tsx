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
 * One seasonal chip shared by the homepage (link) and events (filter button).
 * New Year has a decorative CSS-only snowfall; it does not change hit area,
 * layout or accessible name and respects reduced-motion preferences.
 */
export function OccasionQuickChip({ slug, label, active = false, className, ...action }: OccasionQuickChipProps) {
  const isNewYear = slug === "new-year";
  const chipClassName = cn(
    "relative isolate inline-flex shrink-0 items-center justify-center rounded-full border",
    SECTION_NAV_CHIP_HEIGHT,
    SECTION_NAV_CHIP_HORIZONTAL_PADDING,
    "whitespace-nowrap text-sm font-medium leading-none transition-colors",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
    isNewYear
      ? cn("gap-1.5 text-white", styles.newYear, active && styles.newYearActive)
      : active
        ? "border-primary bg-primary text-primary-foreground hover:bg-primary/90"
        : "border-border bg-background text-foreground hover:border-primary/50 hover:bg-muted",
    className,
  );

  const content = isNewYear ? (
    <>
      <span className={styles.snowLayer} aria-hidden="true">
        {Array.from({ length: 10 }, (_, index) => (
          <span key={index} className={styles.flake} />
        ))}
      </span>
      <svg className={styles.tree} viewBox="0 0 32 36" fill="none" stroke="currentColor" strokeWidth="1.8"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
        <path d="m16 2 1.6 3.6 3.9.4-2.9 2.7.8 3.9-3.4-1.9-3.4 1.9.8-3.9-2.9-2.7 3.9-.4L16 2Z" />
        <path d="m16 11-7 10h3l-5 8h18l-5-8h3l-7-10Z" />
        <path d="M16 29v4" />
      </svg>
      <span className={cn(styles.label, "whitespace-nowrap")}>{label}</span>
      <svg className={styles.snowflakeIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.8" strokeLinecap="round" aria-hidden="true" focusable="false">
        <path d="M12 2v20M2 12h20M4.93 4.93l14.14 14.14M19.07 4.93 4.93 19.07" />
      </svg>
    </>
  ) : (
    <span className="relative z-10 whitespace-nowrap">{label}</span>
  );

  if (action.href !== undefined) {
    return <Link href={action.href} className={chipClassName} aria-current={active ? "page" : undefined}>{content}</Link>;
  }

  return (
    <button type="button" className={chipClassName} aria-pressed={active} onClick={action.onClick}>
      {content}
    </button>
  );
}
