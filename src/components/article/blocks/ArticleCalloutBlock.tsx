import { AlertTriangle, Info, Lightbulb } from "@/components/icons/solar";
import { cn } from "@/lib/utils";
import { articleBlockHtmlForPublic } from "@/lib/article/articleBlockHtml";
import type { ArticleCalloutVariant } from "@/lib/publications/articleMvp";

/** Виды акцента: один источник для сайта и редактора. */
export const CALLOUT_VARIANT_CONFIG: Record<
  ArticleCalloutVariant,
  { Icon: typeof Lightbulb; label: string; classes: string; iconClasses: string }
> = {
  tip: {
    Icon: Lightbulb,
    label: "Совет",
    classes: "bg-[var(--success-soft)]",
    iconClasses: "text-[var(--success-hover)]",
  },
  warning: {
    Icon: AlertTriangle,
    label: "Внимание",
    classes: "bg-[var(--warning-soft)]",
    iconClasses: "text-[var(--warning-hover)]",
  },
  info: {
    Icon: Info,
    label: "Информация",
    classes: "bg-[var(--info-soft)]",
    iconClasses: "text-[var(--info-hover)]",
  },
};

export function ArticleCalloutBlock({
  variant,
  title,
  text,
  className,
}: {
  variant: ArticleCalloutVariant;
  title?: string;
  text: string;
  className?: string;
}) {
  const { Icon, label, classes, iconClasses } = CALLOUT_VARIANT_CONFIG[variant];
  const titleTrim = title?.trim();

  return (
    <div
      role="note"
      aria-label={titleTrim || label}
      className={cn(
        "not-prose my-6 md:my-8 flex gap-3 rounded-xl px-4 py-4 md:px-5 md:py-5",
        classes,
        className,
      )}
    >
      <Icon className={cn("h-5 w-5 shrink-0 mt-0.5", iconClasses)} aria-hidden />
      <div className="min-w-0 flex-1">
        {titleTrim ? (
          <p className="font-sans font-semibold text-[15px] md:text-base text-foreground mb-1">
            {titleTrim}
          </p>
        ) : null}
        <div
          className="font-sans text-[15px] md:text-base leading-relaxed text-foreground/90 [&_p]:mb-2 [&_p:last-child]:mb-0 [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-2"
          dangerouslySetInnerHTML={{ __html: articleBlockHtmlForPublic(text, "text") }}
        />
      </div>
    </div>
  );
}
