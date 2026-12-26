"use client";

import Image from "next/image";
import { ChevronLeftIcon, ChevronRightIcon, PlayIcon } from "@/components/icons/solar";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MediaLightbox } from "@/components/media/MediaLightbox";
import type { EventPageMedia } from "@/lib/event/eventPageTypes";
import type { MediaGalleryItem } from "@/lib/media/galleryTypes";
import { canOptimizeWithNextImage } from "@/lib/media/nextImagePolicy";
import { cn } from "@/lib/utils";

export type PublicationMediaColumnProps = {
  media: EventPageMedia;
  galleryItems?: MediaGalleryItem[];
  galleryMaxVisible?: number;
  fullPoster?: boolean;
  /** `tiles`: large cover with up to three media beside it (event page); phones swipe through all. */
  layout?: "carousel" | "tiles";
  className?: string;
};

function itemPoster(item: MediaGalleryItem): string | null {
  return item.type === "image" ? item.src : item.posterSrc;
}

function highQualityPoster(item: MediaGalleryItem): string | null {
  const poster = itemPoster(item);
  if (!poster || item.type !== "youtube") return poster;

  return poster.replace(
    /\/hqdefault\.jpg(?:\?.*)?$/i,
    "/maxresdefault.jpg",
  );
}

function videoProviderLabel(item: MediaGalleryItem): "Reels" | "Post" | "YouTube" | null {
  if (item.type === "youtube") return "YouTube";
  if (item.type === "instagram") {
    return /instagram\.com\/p\//i.test(item.url) ? "Post" : "Reels";
  }
  return null;
}

function GalleryImage({
  item,
  priority,
  thumbnail = false,
  posterSize,
  imageClassName,
  sizes,
}: {
  item: MediaGalleryItem;
  priority: boolean;
  thumbnail?: boolean;
  posterSize?: { width: number; height: number };
  imageClassName?: string;
  sizes?: string;
}) {
  const originalPoster = itemPoster(item);
  const [src, setSrc] = useState(
    highQualityPoster(item) ?? (item.type === "image" ? "/og-default.jpg" : ""),
  );
  const alt = item.type === "image" ? (item.alt ?? "Фото") : "";
  const className = cn(posterSize ? "block h-auto w-full object-contain" : "absolute inset-0 h-full w-full object-cover", imageClassName);
  const onError = () =>
    setSrc((current) => {
      if (item.type === "youtube" && originalPoster && current !== originalPoster) {
        return originalPoster;
      }
      if (item.type !== "image") return "";
      return current === "/og-default.jpg" ? current : "/og-default.jpg";
    });

  if (!src) return null;

  if (item.type === "image" && canOptimizeWithNextImage(src)) {
    return (
      <Image
        src={src}
        alt={alt}
        {...(posterSize ?? { fill: true })}
        className={className}
        sizes={sizes ?? (thumbnail ? "192px" : "(min-width: 1024px) 440px, 100vw")}
        priority={priority}
        // Next 16 preloads a priority image but no longer raises its fetch priority.
        fetchPriority={priority ? "high" : undefined}
        onError={onError}
      />
    );
  }

  // External legacy images and provider posters stay usable without widening remotePatterns.
  // eslint-disable-next-line @next/next/no-img-element
  return (
    <img
      src={src}
      alt={alt}
      className={className}
      {...posterSize}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : undefined}
      onError={onError}
    />
  );
}

/** One responsive hero DOM shared by Event and Offer publication pages. */
export function PublicationMediaColumn({
  media,
  galleryItems,
  fullPoster = false,
  layout = "carousel",
  className,
}: PublicationMediaColumnProps) {
  const items = useMemo<MediaGalleryItem[]>(() => {
    const poster = media.posterUrl?.trim();
    const rest: MediaGalleryItem[] = (galleryItems ?? [])
      .filter((item) => item.type !== "image" || item.src.trim() !== poster)
      .map((item) => {
        if (item.type === "image" || item.posterSrc || !poster) return item;
        return { ...item, posterSrc: poster };
      });

    if (
      media.trailerYoutubeId &&
      !rest.some(
        (item) =>
          item.type === "youtube" &&
          item.embedId === media.trailerYoutubeId,
      )
    ) {
      rest.push({
        type: "youtube",
        id: "publication-youtube-video",
        url: `https://www.youtube.com/watch?v=${media.trailerYoutubeId}`,
        embedId: media.trailerYoutubeId,
        posterSrc: `https://img.youtube.com/vi/${media.trailerYoutubeId}/hqdefault.jpg`,
        title: media.trailerLabel ?? "Трейлер",
      });
    }

    return poster
      ? [
          {
            type: "image",
            id: "publication-poster",
            src: poster,
            alt: media.posterAlt,
          },
          ...rest,
        ]
      : rest;
  }, [
    galleryItems,
    media.posterAlt,
    media.posterUrl,
    media.trailerLabel,
    media.trailerYoutubeId,
  ]);

  const viewportRef = useRef<HTMLDivElement>(null);
  const thumbRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const announceTimer = useRef<number | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [announcedIndex, setAnnouncedIndex] = useState(0);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const select = useCallback(
    (index: number) => {
      const bounded = Math.max(0, Math.min(index, items.length - 1));
      setActiveIndex(bounded);
      const viewport = viewportRef.current;
      viewport?.scrollTo({
        left: bounded * (viewport.clientWidth || 0),
        behavior: "smooth",
      });
      thumbRefs.current[bounded]?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
        inline: "center",
      });
    },
    [items.length],
  );

  useEffect(() => {
    if (announceTimer.current) window.clearTimeout(announceTimer.current);
    announceTimer.current = window.setTimeout(
      () => setAnnouncedIndex(activeIndex),
      180,
    );
    return () => {
      if (announceTimer.current) window.clearTimeout(announceTimer.current);
    };
  }, [activeIndex]);

  useEffect(() => {
    thumbRefs.current[activeIndex]?.scrollIntoView({
      behavior: "smooth",
      block: "nearest",
      inline: "center",
    });
  }, [activeIndex]);

  if (items.length === 0) return null;

  // Reserve the known ratio, then let the actual cover determine the slide height.
  const posterSize = fullPoster && media.posterUrl?.trim()
    ? { width: media.posterWidth || 1200, height: media.posterHeight || 630 }
    : undefined;
  const secondaryItems = items.slice(1);
  const lightbox = lightboxIndex !== null ? (
    <MediaLightbox items={items} startIndex={lightboxIndex} onClose={() => setLightboxIndex(null)} />
  ) : null;

  if (layout === "tiles") {
    const openLabel = (item: MediaGalleryItem, index: number) =>
      item.type === "image" ? `Открыть фото ${index + 1}` : `Смотреть ${videoProviderLabel(item)}`;
    // Slides are separated by a gap, so scroll to the slide itself rather than by viewport widths.
    const slideTo = (index: number) => {
      const viewport = viewportRef.current;
      const slide = viewport?.children[index] as HTMLElement | undefined;
      if (viewport && slide) viewport.scrollTo({ left: slide.offsetLeft, behavior: "smooth" });
    };
    const arrow = "absolute top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[#141210] shadow-sm lg:hidden";
    return (
      <div className={cn("relative min-w-0", className)}>
        {/* One list: a swipe slider on phones, a portrait cover with three tiles beside it on desktop. */}
        <div
          ref={viewportRef}
          className="relative flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain [scrollbar-width:none] lg:grid lg:grid-cols-[65fr_35fr] lg:grid-rows-3 lg:overflow-visible [&::-webkit-scrollbar]:hidden"
          onScroll={(event) => {
            const node = event.currentTarget;
            const range = node.scrollWidth - node.clientWidth;
            if (range > 0) setActiveIndex(Math.round((node.scrollLeft / range) * (items.length - 1)));
          }}
        >
          {items.map((item, index) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setLightboxIndex(index)}
              aria-label={openLabel(item, index)}
              className={cn(
                "group relative w-full shrink-0 snap-start overflow-hidden rounded-[28px] bg-[#F6F1E9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#EF8759]",
                // Phones show the whole cover and it sets the slide height; a video-only lead has no size of its own.
                index === 0 && !posterSize && "max-lg:aspect-[4/5]",
                index === 0 && "lg:row-span-3 lg:aspect-[2/3]",
                index > 0 && "lg:col-start-2",
                index > 3 && "lg:hidden",
              )}
            >
              <GalleryImage
                item={item}
                priority={index === 0}
                posterSize={index === 0 ? posterSize : undefined}
                imageClassName={index === 0 && posterSize ? "lg:absolute lg:inset-0 lg:h-full lg:object-cover" : undefined}
                sizes={index === 0 ? undefined : "(min-width: 1024px) 220px, 100vw"}
              />
              {item.type !== "image" ? (
                <span className="absolute inset-0 flex items-center justify-center">
                  <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-[#EF8759] shadow-sm transition-transform group-hover:scale-105">
                    <PlayIcon className="h-5 w-5 translate-x-px" aria-hidden />
                  </span>
                </span>
              ) : null}
              {index === 3 && items.length > 4 ? (
                <span className="absolute bottom-3 right-3 rounded-full bg-black/55 px-2.5 py-1 text-[12px] text-white max-lg:hidden">Ещё {items.length - 4}</span>
              ) : null}
            </button>
          ))}
        </div>
        {items.length > 1 ? (
          <>
            {activeIndex > 0 && (
              <button type="button" onClick={() => slideTo(activeIndex - 1)} aria-label="Предыдущее медиа" className={cn(arrow, "left-3")}>
                <ChevronLeftIcon className="h-5 w-5" aria-hidden />
              </button>
            )}
            {activeIndex < items.length - 1 && (
              <button type="button" onClick={() => slideTo(activeIndex + 1)} aria-label="Следующее медиа" className={cn(arrow, "right-3")}>
                <ChevronRightIcon className="h-5 w-5" aria-hidden />
              </button>
            )}
            <div role="status" className="pointer-events-none absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-1.5 rounded-full bg-black/35 px-2 py-1.5 lg:hidden">
              <span className="sr-only">{activeIndex + 1} из {items.length}</span>
              {items.map((item, index) => (
                <span key={item.id} aria-hidden className={cn("h-1.5 w-1.5 rounded-full", index === activeIndex ? "bg-white" : "bg-white/50")} />
              ))}
            </div>
          </>
        ) : null}
        {lightbox}
      </div>
    );
  }

  return (
    <div
      className={cn("min-w-0 space-y-2.5", className)}
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault();
          select(activeIndex + (event.key === "ArrowRight" ? 1 : -1));
        }
      }}
      aria-label="Галерея публикации"
    >
      <div className="relative overflow-hidden rounded-[18px] bg-[#E8E0D4]">
        <div
          ref={viewportRef}
          className="flex snap-x snap-mandatory overflow-x-auto scroll-smooth overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          onScroll={(event) => {
            const node = event.currentTarget;
            if (node.clientWidth) {
              setActiveIndex(
                Math.max(
                  0,
                  Math.min(
                    Math.round(node.scrollLeft / node.clientWidth),
                    items.length - 1,
                  ),
                ),
              );
            }
          }}
        >
          {items.map((item, index) => {
            const isVideo = item.type !== "image";
            const providerLabel = videoProviderLabel(item);

            return (
              <button
                key={item.id}
                type="button"
                className={cn(!posterSize && "aspect-[4/5]", "group relative w-full shrink-0 snap-start overflow-hidden text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#EF8759]")}
                onClick={() => setLightboxIndex(index)}
                aria-label={
                  isVideo
                    ? `Смотреть ${providerLabel ?? item.title ?? "видео"}`
                    : `Открыть фото ${index + 1}`
                }
              >
                {posterSize && index === 0 ? (
                  <GalleryImage item={item} priority posterSize={posterSize} />
                ) : (
                  <GalleryImage item={item} priority={index === 0} />
                )}
                {isVideo ? (
                  <span className="absolute inset-0 flex items-center justify-center bg-black/25">
                    <span className="flex h-14 w-14 items-center justify-center rounded-full bg-white/25 backdrop-blur-sm transition-transform group-hover:scale-105">
                      <PlayIcon
                        className="h-6 w-6 translate-x-px text-white"
                        aria-hidden
                      />
                    </span>
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        {items.length > 1 ? (
          <>
            <button
              type="button"
              onClick={() => select(activeIndex - 1)}
              disabled={activeIndex === 0}
              aria-label="Предыдущее медиа"
              className="absolute left-3 top-1/2 z-10 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[#141210] shadow-sm backdrop-blur-sm transition hover:bg-white disabled:pointer-events-none disabled:opacity-35"
            >
              <ChevronLeftIcon className="h-5 w-5" aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => select(activeIndex + 1)}
              disabled={activeIndex === items.length - 1}
              aria-label="Следующее медиа"
              className="absolute right-3 top-1/2 z-10 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[#141210] shadow-sm backdrop-blur-sm transition hover:bg-white disabled:pointer-events-none disabled:opacity-35"
            >
              <ChevronRightIcon className="h-5 w-5" aria-hidden />
            </button>

            <div
              className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-black/55 px-2.5 py-1 text-xs text-white backdrop-blur-sm"
              role="status"
              aria-live="polite"
            >
              {announcedIndex + 1} / {items.length}
            </div>
          </>
        ) : null}
      </div>

      {secondaryItems.length > 0 ? (
        <div
          className="flex gap-2.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          role="list"
          aria-label="Миниатюры галереи"
        >
          {secondaryItems.map((item, secondaryIndex) => {
            const index = secondaryIndex + 1;
            const providerLabel = videoProviderLabel(item);
            const isVideo = providerLabel !== null;

            return (
              <button
                key={item.id}
                ref={(node) => {
                  thumbRefs.current[index] = node;
                }}
                type="button"
                role="listitem"
                aria-label={
                  isVideo
                    ? `Показать ${providerLabel}`
                    : `Показать фото ${index + 1}`
                }
                aria-current={activeIndex === index ? "true" : undefined}
                onClick={() => select(index)}
                className={cn(
                  "relative aspect-[4/5] w-24 shrink-0 overflow-hidden rounded-xl border-2 bg-[#E8E0D4]",
                  activeIndex === index
                    ? "border-[#E86A3A]"
                    : "border-transparent",
                )}
              >
                <GalleryImage item={item} priority={false} thumbnail />
                {isVideo ? (
                  <>
                    <span className="absolute inset-0 bg-black/25" />
                    <span className="absolute inset-0 flex items-center justify-center">
                      <PlayIcon
                        className="h-5 w-5 translate-x-px text-white"
                        aria-hidden
                      />
                    </span>
                    <span className="absolute bottom-2 left-2 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-white backdrop-blur-sm">
                      {providerLabel}
                    </span>
                  </>
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}

      {lightbox}
    </div>
  );
}
