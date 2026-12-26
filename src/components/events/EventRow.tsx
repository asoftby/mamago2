import type { CSSProperties } from "react";
import Image from "next/image";
import Link from "next/link";
import { renderCurrencyText } from "@/components/icons/BelarusianRubleIcon";
import { formatCompactPrice } from "@/components/shared/PublicationPriceDisplay";
import { SaveHeart } from "@/features/save/SaveHeart";
import { cn } from "@/lib/utils";
import { canOptimizeWithNextImage } from "@/lib/media/nextImagePolicy";
import type { EventCardProps } from "./EventCard";
import { EventCardCtaButton } from "./EventCardCtaButton";
import { ROW_COVER_CLASS } from "./rowCover";

export type EventRowProps = Pick<
  EventCardProps,
  "id" | "title" | "imageUrl" | "imagePriority" | "categoryLabel" | "metaLabel" | "priceLabel" | "saveMeta" | "rating" | "reviewsCount" | "cta" | "bookingOccurrence"
> & {
  /** Без ссылки карточка только показывает публикацию (например, в окне продвижения). */
  href?: string;
  headingLevel?: "h3" | "span";
  /** Сетка афиши: на телефоне строка, с `sm` — та же карточка с большой обложкой. */
  poster?: { aspectRatio: string; objectTop?: boolean; sizes: string };
};

/**
 * Event card of the new interface (home, «Куда пойти», «Похожие события»):
 * portrait cover, category, title, date, price, «Купить билет» / «Записаться», heart.
 */
export function EventRow({
  id, title, href, imageUrl, imagePriority, categoryLabel, metaLabel, priceLabel, saveMeta, rating, reviewsCount,
  headingLevel: Title = "h3", poster, cta, bookingOccurrence,
}: EventRowProps) {
  const ctaButton = (variant: "row" | "cover") => cta && (
    <EventCardCtaButton eventId={id} eventTitle={title} cta={cta} citySlug={href?.match(/^\/([^/]+)\/events\//)?.[1]}
      variant={variant} planAttribution={saveMeta?.planAttribution} planOccurrence={bookingOccurrence} />
  );
  const Body = href ? Link : "span";
  const image = cn("h-full w-full object-cover", poster?.objectTop && "object-top");
  const stars = rating != null && reviewsCount != null && reviewsCount >= 5
    ? `★ ${rating.toLocaleString("ru-RU", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} (${reviewsCount})`
    : null;
  return (
    <div className={cn("relative flex h-full items-center gap-2.5 py-2", poster && "sm:block sm:py-0")}>
      <Body href={href as string} className={cn("flex min-w-0 flex-1 items-center gap-4 text-[#141210]", poster && "sm:block")}>
        <span
          data-masonry-media
          style={poster ? ({ "--poster": poster.aspectRatio } as CSSProperties) : undefined}
          className={cn(
            "relative block shrink-0 overflow-hidden rounded-2xl bg-[#F6F1E9]", ROW_COVER_CLASS,
            poster && "sm:h-auto sm:w-full sm:rounded-[18px] sm:[aspect-ratio:var(--poster)]",
          )}
        >
          {imageUrl && canOptimizeWithNextImage(imageUrl) ? (
            <Image src={imageUrl} alt="" fill sizes={poster?.sizes ?? "105px"} className={image}
              loading={imagePriority ? "eager" : "lazy"} fetchPriority={imagePriority ? "high" : undefined} />
          ) : imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={imageUrl} alt="" loading={imagePriority ? "eager" : "lazy"} className={image} />
          ) : null}
        </span>
        <span className={cn("flex min-w-0 flex-1 flex-col gap-0.5", poster && "sm:mt-3 sm:px-0.5", cta && (poster ? "max-sm:pb-10" : "pb-10"))}>
          {(categoryLabel || stars) && (
            <span className="text-[14px] leading-snug text-[#5C544B]">{[categoryLabel, stars].filter(Boolean).join(" · ")}</span>
          )}
          <Title className="m-0 line-clamp-2 text-[17px] font-semibold leading-tight tracking-[-0.01em]">{title}</Title>
          {metaLabel && <span className="text-[15px] leading-snug text-[#5C544B]">{metaLabel}</span>}
          {priceLabel && (
            <span className="text-[15px] font-semibold leading-snug">
              {renderCurrencyText(formatCompactPrice(priceLabel), { iconSize: "digit" })}
            </span>
          )}
        </span>
      </Body>
      {/* Кнопка записи вне ссылки: в строке — под ценой (место держит отступ текста), на большой обложке — поверх неё. */}
      {cta ? <div className={cn("absolute bottom-2 left-[121px] flex", poster && "sm:hidden")}>{ctaButton("row")}</div> : null}
      {cta && poster ? (
        <div className="pointer-events-none absolute inset-x-0 top-0 hidden items-end justify-end p-3 sm:flex" style={{ aspectRatio: poster.aspectRatio }}>
          {ctaButton("cover")}
        </div>
      ) : null}
      {saveMeta && (
        <SaveHeart
          activityId={id}
          activityTitle={title}
          coverImageUrl={imageUrl}
          ticket={{ priceLabel }}
          eventPlanDateISO={saveMeta.dateISO ?? null}
          eventPlanDateEndISO={saveMeta.dateEndISO ?? null}
          source={saveMeta.source}
          planAttribution={saveMeta.planAttribution}
          className={cn(
            "h-11 w-11 shrink-0 bg-[#F6F1E9] text-[#EF8759] shadow-none hover:text-[#EF8759]",
            poster && "sm:absolute sm:right-3 sm:top-3 sm:h-9 sm:w-9 sm:bg-white/85",
          )}
        />
      )}
    </div>
  );
}

/** Rows as one column on phones and three on desktop, with «Все события» under them. */
export function EventRowList({ children, allHref, onAllClick }: {
  children: React.ReactNode;
  allHref: string;
  onAllClick?: () => void;
}) {
  return (
    <>
      <div className="grid grid-cols-1 lg:grid-cols-3 lg:gap-x-8 lg:gap-y-2">{children}</div>
      <Link href={allHref} onClick={onAllClick}
        className="mx-auto mt-2.5 flex h-[54px] w-full items-center justify-center rounded-full bg-[#F6F1E9] text-[17px] font-semibold text-[#141210] hover:bg-[#ECE6DD] lg:mt-8 lg:h-[52px] lg:w-[280px]">
        Все события
      </Link>
    </>
  );
}
