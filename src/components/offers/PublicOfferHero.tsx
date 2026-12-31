"use client";

import { BookAgain, BookedStateLink } from "@/components/request/BookedState";
import type { BookedState } from "@/lib/event/ownEventBooking";
import { publicOfferShowsPaidPrices } from "./publicOfferPriceLabel";
import { BookingCountdown, pluralReviews } from "./OfferHero";
import type { ReactNode, RefObject } from "react";
import { EventTopBar } from "@/components/event-page/EventPageBlocks";
import type { OfferPageData } from "@/lib/offer/offerPageTypes";
import { PublicationHeroLayout } from "@/components/publication-page/PublicationHeroLayout";
import {
  PUBLICATION_PRIMARY_ACTION_CLASS,
} from "@/components/publication-page/publicationStyles";
import { PublicationMediaColumn } from "@/components/media/PublicationMediaColumn";
import { mapOfferPageMedia } from "@/lib/media/mapOfferPageMedia";
import { EventHeading } from "@/components/event-page/EventDecisionPanel";
import { formatCompactPrice } from "@/components/shared/PublicationPriceDisplay";
import { Button } from "@/components/ui/button";
import { renderCurrencyText } from "@/components/icons/BelarusianRubleIcon";
import { cn } from "@/lib/utils";

export interface PublicOfferHeroProps {
  data: OfferPageData;
  priceLabel: string;
  sessionLine?: string;
  isPrimaryLoading?: boolean;
  isSaved: boolean;
  canEditOffer: boolean;
  ctaRef: RefObject<HTMLElement | null>;
  directSlot?: ReactNode;
  /** Заявка уже отправлена: вместо кнопки записи — её статус. */
  booked?: BookedState | null;
  ownerEditSlot?: ReactNode;
  onPrimary: () => void;
  onSave: () => void;
}

const PRODUCT_LABELS: Record<string, string> = {
  PLACE_VISIT: "Предложение",
  ONE_TIME_ACTIVITY: "Занятие",
  REGULAR_ACTIVITY: "Занятия",
  CAMP: "Лагерь",
  PARTY_SERVICE: "Услуга",
  PARTY_PACKAGE: "Праздник под ключ",
};

/** Presentation only: every action is supplied by the existing OfferPageView controller. */
export function PublicOfferHero({
  data,
  priceLabel,
  sessionLine,
  isPrimaryLoading,
  isSaved,
  ctaRef,
  directSlot,
  booked = null,
  ownerEditSlot,
  onPrimary,
  onSave,
  details,
}: PublicOfferHeroProps & { details?: ReactNode }) {
  const media = mapOfferPageMedia(data.media, data.title);
  const label =
    PRODUCT_LABELS[data.productType ?? ""] ??
    (data.offerType === "CAMP"
      ? "Лагерь"
      : data.offerType === "REGULAR"
        ? "Занятия"
        : "Предложение");
  const isClass = data.productType === "REGULAR_ACTIVITY" || data.productType === "ONE_TIME_ACTIVITY";
  const age = data.metaGrid.find((fact) =>
    /age|возраст/i.test(`${fact.id} ${fact.label}`),
  );
  return (
    <>
    <EventTopBar backHref={`/${data.citySlug}/${isClass ? "classes" : "offers"}`} title={data.title} isSaved={isSaved} onSave={onSave} />
    <PublicationHeroLayout
      details={details}
      media={
        <PublicationMediaColumn
          fullPoster
          layout="tiles"
          media={media.media}
          galleryItems={media.galleryItems}
        />
      }
      heading={
        <div className="min-w-0">
          <EventHeading data={{ categoryLabel: label, ageFromBadge: age?.value, title: data.title }} />
        </div>
      }
      decision={
        <div className="flex min-w-0 flex-col break-words">
          {data.shortDescription?.trim() && (
            <p className="mt-3 text-[16px] leading-relaxed text-[#5C544B]">{data.shortDescription}</p>
          )}
          <div ref={ctaRef as RefObject<HTMLDivElement | null>}>
            {!isClass && (sessionLine || priceLabel) && (
              <div className="mt-5 rounded-[24px] bg-[#F6F1E9] px-5 py-5">
                {priceLabel && (
                  <p className="m-0 flex flex-wrap items-baseline gap-x-3">
                    <span className="text-[34px] font-semibold leading-tight tracking-[-0.03em] text-[#141210]">
                      {renderCurrencyText(formatCompactPrice(priceLabel), { iconSize: "digit" })}
                    </span>
                    {data.pricing.oldPrice && publicOfferShowsPaidPrices(data.pricing) && (
                      <span className="text-[15px] text-[#6F675F] line-through">
                        {renderCurrencyText(data.pricing.oldPrice, { iconSize: "sm" })}
                      </span>
                    )}
                  </p>
                )}
                {sessionLine && (
                  <p className="m-0 mt-1 text-[15px] text-[#5C544B]">
                    {data.schedule?.type === "shifts" ? "Ближайшая смена: " : ""}{sessionLine}
                  </p>
                )}
              </div>
            )}
            {data.pricing.promotionText && (
              <p className="mt-3 text-[14px] font-semibold text-[#A84A22]">{data.pricing.promotionText}</p>
            )}
            {data.pricing.promoUntil && <BookingCountdown until={data.pricing.promoUntil} />}
            {booked ? (
              <div className="mt-4 flex flex-col">
                <BookedStateLink state={booked} testId="offer-booked-state" className="w-full" />
                {data.hasPrimaryAction !== false && <BookAgain label="Записаться ещё раз" onClick={onPrimary} />}
              </div>
            ) : data.hasPrimaryAction !== false && (
              <Button
                type="button"
                onClick={onPrimary}
                disabled={isPrimaryLoading}
                className={cn(PUBLICATION_PRIMARY_ACTION_CLASS, "mt-4 w-full min-w-0 whitespace-normal", isClass && "hidden lg:inline-flex")}
              >
                {isPrimaryLoading ? "Загрузка..." : data.cta.primaryLabel}
              </Button>
            )}
            {directSlot && <div className="mt-3">{directSlot}</div>}
            {data.averageRating != null && (
              <a href="#reviews" className="mt-3 inline-block text-[14px] text-[#5C544B]">
                ★ {data.averageRating.toFixed(1)}
                {data.reviewsCount ? ` · ${pluralReviews(data.reviewsCount)}` : ""}
              </a>
            )}
            {ownerEditSlot && <div className="mt-4">{ownerEditSlot}</div>}
          </div>
        </div>
      }
    />
    </>
  );
}
