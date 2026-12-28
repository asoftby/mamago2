import { EventCard, type EventCardProps } from "@/components/events/EventCard";

export type OfferCardProps = Pick<EventCardProps,
  "id" | "title" | "rating" | "reviewsCount" | "isPromoted" | "href" | "imageUrl" |
  "onOpen" | "imagePriority" | "categoryLabel" | "priceLabel" | "coverRatio" | "imageSizes" | "className"
> & {
  /** Возраст и даты под названием, например "5–10 лет · 20 июл.–18 авг." */
  dateLabel?: string;
  saveDateISO?: string | null;
  saveDateEndISO?: string | null;
  saveSource?: string;
  hideSave?: boolean;
};

/** Занятие или предложение: та же карточка, что у события, сохраняется по offerId. */
export function OfferCard({ dateLabel, saveDateISO, saveDateEndISO, saveSource, hideSave, ...card }: OfferCardProps) {
  return (
    <EventCard
      {...card}
      metaLabel={dateLabel}
      saveMeta={hideSave ? undefined : { offerId: card.id, dateISO: saveDateISO, dateEndISO: saveDateEndISO, source: saveSource }}
    />
  );
}
