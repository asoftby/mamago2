import { EventCard, type EventCardProps } from "@/components/events/EventCard";
import { OFFER_COVER_RATIO } from "@/components/events/eventCardLayout";

export type OfferCardProps = Pick<EventCardProps,
  "id" | "title" | "rating" | "reviewsCount" | "isPromoted" | "href" | "imageUrl" |
  "onOpen" | "imagePriority" | "categoryLabel" | "priceLabel" | "coverRatio" | "imageSizes" | "className" | "cta"
> & {
  /** Возраст и даты под названием, например "5–10 лет · 20 июл.–18 авг." */
  dateLabel?: string;
  saveDateISO?: string | null;
  saveDateEndISO?: string | null;
  saveSource?: string;
  hideSave?: boolean;
};

/** Занятие или предложение: та же карточка, что у события, сохраняется по offerId. */
export function OfferCard({ dateLabel, saveDateISO, saveDateEndISO, saveSource, hideSave, coverRatio = OFFER_COVER_RATIO, cta, ...card }: OfferCardProps) {
  // Кнопка есть на каждой карточке; `cta={null}` — запись не нужна.
  const action = cta === undefined
    ? { kind: "page" as const, label: "Записаться" as const, url: `${card.href}${card.href.includes("?") ? "&" : "?"}book=1` }
    : cta;
  return (
    <EventCard
      {...card}
      cta={action}
      coverRatio={coverRatio}
      metaLabel={dateLabel}
      saveMeta={hideSave ? undefined : { offerId: card.id, dateISO: saveDateISO, dateEndISO: saveDateEndISO, source: saveSource }}
    />
  );
}
