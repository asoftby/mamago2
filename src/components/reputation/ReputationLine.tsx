import { ChatIcon, StarBoldIcon } from "@/components/icons/solar";
import { plural } from "@/features/discussions/model";
import { cn } from "@/lib/utils";

/** Rating, reviews and discussions in one line: compact on cards (two equal marks, icon and number),
 * worded with anchors on detail pages. */
export function ReputationLine({ rating, reviewsCount = 0, discussionsCount = 0, compact = false, reviewsHref = "#reviews", discussionsHref = "#talk", source, className }: {
  rating?: number | null; reviewsCount?: number; discussionsCount?: number; compact?: boolean;
  reviewsHref?: string; discussionsHref?: string; source?: string | null; className?: string;
}) {
  const hasRating = rating != null && reviewsCount > 0;
  if (!hasRating && discussionsCount <= 0) return null;
  const score = rating?.toLocaleString("ru-RU", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const reviews = `${reviewsCount.toLocaleString("ru-RU")} ${plural(reviewsCount, "отзыв", "отзыва", "отзывов")}`;
  const discussions = `${discussionsCount} ${plural(discussionsCount, "обсуждение", "обсуждения", "обсуждений")}`;
  const star = compact ? "h-3 w-3" : "h-[18px] w-[18px]";
  // The bubble glyph fills more of its box than the star, so the box is a touch smaller.
  const bubble = compact ? "h-[11px] w-[11px]" : "h-4 w-4";
  const mark = cn("inline-flex items-center", compact ? "gap-[3px]" : "gap-1.5");
  const link = "underline decoration-dashed underline-offset-4 transition-colors hover:text-foreground";

  return (
    <div className={cn("flex flex-wrap items-center text-muted-foreground", compact ? "gap-x-2.5 text-[12px]" : "gap-x-4 gap-y-1 text-[14px] sm:text-[16px]", className)}>
      {hasRating && (
        <span className={mark}>
          <StarBoldIcon className={cn(star, "text-primary")} />
          <span className="font-semibold tabular-nums text-foreground" aria-label={compact ? `${score}, ${reviews}` : undefined}>{score}</span>
          {!compact && <a href={reviewsHref} className={link}>{reviews}{source ? ` · ${source}` : ""}</a>}
        </span>
      )}
      {discussionsCount > 0 && (
        <span className={mark}>
          <ChatIcon className={cn(bubble, "text-primary")} />
          {compact
            ? <span className="font-semibold tabular-nums text-foreground" aria-label={discussions}>{discussionsCount}</span>
            : <a href={discussionsHref} className={link}>{discussions}</a>}
        </span>
      )}
    </div>
  );
}
