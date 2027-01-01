"use client";

import { BLOCK_HEADING } from "@/components/publication-page/blockTitle";
import { OfferCard, type OfferCardProps } from "./OfferCard";
import { HOME_CARD_IMAGE_SIZES, HOME_CARD_SHELL } from "@/components/events/eventCardLayout";
import { HorizontalCardRow } from "@/features/city-home/components/HorizontalCardRow";
import { CityHomeAllLink } from "@/features/city-home/components/CityHomeAllLink";

export type RelatedOffer = Pick<OfferCardProps, "id" | "title" | "href" | "imageUrl" | "priceLabel" | "dateLabel" | "categoryLabel" |
  "rating" | "reviewsCount" | "isPromoted" | "saveDateISO" | "saveDateEndISO" | "cta">;

/** Same carousel, poster sizing and offer cards as the city homepage classes row. */
export function RelatedOffersCarousel({ offers, citySlug, title = "Другие наши предложения" }: {
  offers: RelatedOffer[];
  citySlug: string;
  title?: string;
}) {
  if (!offers.length) return null;

  return (
    <section aria-labelledby="other-business-offers-title" className="min-w-0">
      <HorizontalCardRow
        headerTitle={
          <h2 id="other-business-offers-title" className={BLOCK_HEADING}>
            {title}
          </h2>
        }
        navLeading={<CityHomeAllLink href={`/${citySlug}/classes`} label="[все занятия]" />}
      >
        {offers.map((item) => (
          <div key={item.id} className={HOME_CARD_SHELL}>
            <OfferCard {...item} coverRatio="1/1" imageSizes={HOME_CARD_IMAGE_SIZES} />
          </div>
        ))}
      </HorizontalCardRow>
    </section>
  );
}
