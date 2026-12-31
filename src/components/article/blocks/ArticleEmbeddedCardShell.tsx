"use client";

import Image from "next/image";
import Link from "next/link";
import { ReactNode, useEffect, useRef, useState } from "react";
import { ArrowRight, Heart } from "@/components/icons/solar";
import { cn } from "@/lib/utils";
import { SaveHeart } from "@/features/save/SaveHeart";

function ExpandableDescription({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  const [needsToggle, setNeedsToggle] = useState(false);
  const textRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const el = textRef.current;
    if (!el) return;

    const measure = () => {
      if (expanded) return;
      setNeedsToggle(el.scrollHeight > el.clientHeight + 1);
    };

    measure();

    const observer = new ResizeObserver(measure);
    observer.observe(el);

    return () => observer.disconnect();
  }, [text, expanded]);

  return (
    <div>
      <p
        ref={textRef}
        className={cn("text-sm text-muted-foreground leading-relaxed", !expanded && "line-clamp-5")}
      >
        {text}
      </p>
      {needsToggle ? (
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setExpanded((v) => !v);
          }}
          className="mt-1 text-sm font-semibold text-primary hover:text-primary/80"
          aria-expanded={expanded}
        >
          {expanded ? "Свернуть" : "Показать полностью"}
        </button>
      ) : null}
    </div>
  );
}

/**
 * ArticleEmbeddedCardShell — unified card template for all article product blocks.
 *
 * Layout: horizontal — image LEFT (fixed width), content RIGHT.
 * Actions: 1 primary CTA button + ❤️ overlay (top-right of media, adds to plan).
 */

export interface ArticleEmbeddedCardShellProps {
  href: string;

  // Media
  image?: string;
  imageAlt?: string;
  placeholderIcon?: ReactNode;
  placeholderGradient?: string;
  imagePill?: ReactNode;
  /** Inset the image with padding and its own rounded corners instead of a flush, edge-to-edge fill. */
  imagePadded?: boolean;

  // Content
  typeLabel: string;
  title: string;
  metaItems?: ReactNode[];
  description?: string;
  /** Clamp the description to 5 lines with a "Показать полностью" toggle instead of a fixed 2-line clamp. */
  descriptionExpandable?: boolean;

  // CTA
  primaryCta: string;

  // Plan action — if activityId provided, uses full SaveHeart with modal
  activityId?: string;
  onSave?: () => void;
  /** false: у объекта нечего сохранять в план. */
  showSave?: boolean;

  className?: string;
}

export function ArticleEmbeddedCardShell({
  href,
  image,
  imageAlt,
  placeholderIcon,
  placeholderGradient = "from-slate-100 to-slate-200",
  imagePill,
  imagePadded = false,
  typeLabel,
  title,
  metaItems,
  description,
  descriptionExpandable = false,
  primaryCta,
  activityId,
  onSave,
  showSave = true,
  className,
}: ArticleEmbeddedCardShellProps) {
  const [saved, setSaved] = useState(false);
  const [animating, setAnimating] = useState(false);
  const visibleMeta = metaItems?.filter(Boolean) ?? [];

  function handleSave(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    setSaved((v) => !v);
    setAnimating(true);
    setTimeout(() => setAnimating(false), 300);
    onSave?.();
  }

  return (
    <div className={cn("article-block not-prose", className)}>
      <Link href={href} className="group block">
        <div className="rounded-2xl overflow-hidden bg-white font-sans shadow-sm border border-black/[0.06] hover:shadow-md transition-shadow duration-200">
          <div className="flex flex-col md:flex-row">

            {/* ── Media area ── */}
            <div className="relative w-full h-40 sm:h-auto sm:aspect-square md:w-1/3 bg-muted overflow-hidden">
              {image ? (
                imagePadded ? (
                  <div className="relative h-full w-full p-3">
                    <div className="relative h-full w-full overflow-hidden rounded-xl bg-muted">
                      <Image
                        src={image}
                        alt={imageAlt ?? title}
                        fill
                        className="object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                    </div>
                  </div>
                ) : (
                  <Image
                    src={image}
                    alt={imageAlt ?? title}
                    fill
                    className="object-cover group-hover:scale-[1.03] transition-transform duration-300"
                  />
                )
              ) : (
                <div className={`absolute inset-0 bg-gradient-to-br ${placeholderGradient} flex items-center justify-center`}>
                  {placeholderIcon}
                </div>
              )}

              {/* Image pill — top-left */}
              {imagePill && (
                <div className="absolute top-2.5 left-2.5">{imagePill}</div>
              )}

              {/* ❤️ Save to plan — on mobile, top-right of media */}
              {activityId ? (
                <div
                  className="absolute top-3 right-3 md:hidden"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                  }}
                >
                  <SaveHeart
                    activityId={activityId}
                    activityTitle={title}
                    coverImageUrl={image}
                  />
                </div>
              ) : showSave ? (
                <button
                  type="button"
                  onClick={handleSave}
                  aria-label={saved ? "Сохранено" : "В план"}
                  className={cn(
                    "absolute top-3 right-3 md:hidden flex h-[40px] w-[40px] items-center justify-center rounded-full bg-white shadow-sm transition-all hover:scale-105 active:scale-95",
                    saved ? "text-primary" : "text-muted-foreground hover:text-primary"
                  )}
                >
                  <Heart
                    className={cn(
                      "h-5 w-5 transition-all duration-300",
                      saved && "fill-current",
                      animating && "scale-125"
                    )}
                  />
                </button>
              ) : null}
            </div>

            {/* ── Content ── */}
            <div className="relative flex flex-col justify-between gap-2 p-4 flex-1 min-w-0 md:w-2/3">

              {/* ❤️ Save to plan — top-right of content area */}
              {activityId ? (
                <div
                  className="absolute top-3 right-3 hidden md:block"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                  }}
                >
                  <SaveHeart
                    activityId={activityId}
                    activityTitle={title}
                    coverImageUrl={image}
                  />
                </div>
              ) : showSave ? (
                <button
                  type="button"
                  onClick={handleSave}
                  aria-label={saved ? "Сохранено" : "В план"}
                  className={cn(
                    "absolute top-3 right-3 hidden md:flex h-[40px] w-[40px] items-center justify-center rounded-full bg-white shadow-sm transition-all hover:scale-105 active:scale-95",
                    saved ? "text-primary" : "text-muted-foreground hover:text-primary"
                  )}
                >
                  <Heart
                    className={cn(
                      "h-5 w-5 transition-all duration-300",
                      saved && "fill-current",
                      animating && "scale-125"
                    )}
                  />
                </button>
              ) : null}

              <span className="inline-flex self-start text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/70">
                {typeLabel}
              </span>

              <h3
                className="!font-sans font-bold text-[0.9375rem] leading-snug text-foreground group-hover:text-primary transition-colors line-clamp-2 pr-10 -mt-1"
              >
                {title}
              </h3>

              {visibleMeta.length > 0 && (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                  {visibleMeta.map((item, i) => (
                    <span key={i} className="flex items-center gap-x-2">
                      {item}
                      {i < visibleMeta.length - 1 && (
                        <span className="opacity-25 select-none">·</span>
                      )}
                    </span>
                  ))}
                </div>
              )}

              {description && (
                descriptionExpandable ? (
                  <ExpandableDescription text={description} />
                ) : (
                  <p className="text-sm text-muted-foreground leading-relaxed line-clamp-2">
                    {description}
                  </p>
                )
              )}

              <div className="pt-1 mt-0.5">
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-1.5 text-sm font-medium text-primary-foreground">
                  {primaryCta}
                  <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </div>

            </div>
          </div>
        </div>
      </Link>
    </div>
  );
}
