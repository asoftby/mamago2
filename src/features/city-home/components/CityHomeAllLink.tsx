import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

/** «[все события]» → «Все события» для aria-label круглой мобильной кнопки. */
export function allLinkAccessibleName(label: string): string {
  const text = label.replace(/^\[|\]$/g, "").trim();
  return text.charAt(0).toLocaleUpperCase("ru") + text.slice(1);
}

/**
 * Ссылка «[все …]» в стиле подписи «2.0 beta» (font-mono).
 * На мобилке (< sm) — круглая кнопка со стрелкой на персиковом фоне (как выбранный чип «Моего плана»),
 * от sm и выше — прежняя текстовая ссылка.
 */
export function CityHomeAllLink({
  href,
  label,
  className,
}: {
  href: string;
  label: string;
  className?: string;
}) {
  return (
    <Link
      href={href}
      aria-label={allLinkAccessibleName(label)}
      className={cn(
        "inline-flex shrink-0 items-center transition-opacity hover:opacity-70",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        // Mobile: round arrow button, same size as the former nav buttons.
        "size-9 justify-center rounded-full bg-[var(--plan-selected)] text-[var(--plan-on-selected)]",
        // sm+: unchanged text link.
        "sm:size-auto sm:h-8 sm:max-w-full sm:justify-start sm:rounded-sm sm:bg-transparent",
        "sm:font-mono sm:font-normal sm:lowercase sm:text-[12px] md:text-[13px] sm:leading-none sm:text-primary sm:whitespace-nowrap",
        className,
      )}
    >
      <ChevronRight className="size-4 sm:hidden" strokeWidth={2} aria-hidden />
      <span className="hidden sm:inline" aria-hidden>{label}</span>
    </Link>
  );
}
