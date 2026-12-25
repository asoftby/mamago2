"use client";

import { ReviewStars } from "@/components/ui/stars";
import { useState } from "react";
import { PublicationReviewsSection, type PublicationReview } from "@/components/publication-page/PublicationReviewsSection";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { EventBlock } from "./EventBlock";

/** One summary card; all reviews open in a side panel that reuses the shared list. */
export function EventReviewsCard({ reviews, eventId, rating, count }: {
  reviews: PublicationReview[];
  eventId: string;
  rating?: number;
  count: number;
}) {
  const [open, setOpen] = useState(false);
  const top = reviews.find((review) => review.text?.trim()) ?? reviews[0];
  if (!top) return null;
  return (
    <EventBlock title="Отзывы">
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" className="block w-full rounded-[24px] bg-[#F6F1E9] p-[18px] text-left text-[#141210]">
        <span className="flex flex-col items-center gap-1">
          {rating !== undefined && (
            <span className="flex items-center gap-2.5">
              <ReviewStars rating={rating} size="h-5 w-5" />
              <span className="text-[34px] font-semibold leading-tight">{rating.toFixed(1).replace(".", ",")}</span>
            </span>
          )}
          <span className="text-[14px] text-[#5C544B]">Отзывов: {count}</span>
        </span>
        {top.text && <span className="mt-3.5 line-clamp-3 border-t border-[rgba(20,18,16,0.1)] pt-3.5 text-[16px] leading-normal text-[#3A332B]">{top.text}</span>}
        <span className="mt-1 block text-[13.5px] text-[#5C544B]">{top.authorName}</span>
        <span className="mt-3.5 flex items-center justify-between text-[16px] font-semibold text-primary">
          Все отзывы<span aria-hidden className="text-[22px] leading-none">›</span>
        </span>
      </button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="w-full overflow-y-auto bg-white sm:max-w-[640px]" aria-describedby={undefined}>
          <SheetTitle className="sr-only">Отзывы о событии</SheetTitle>
          <PublicationReviewsSection
            reviews={reviews}
            placeId={`event-${eventId}`}
            title="Отзывы о событии"
            subjectLabel="событии"
            rating={rating}
            reviewCount={rating === undefined ? undefined : count}
            legacyMode
          />
        </SheetContent>
      </Sheet>
    </EventBlock>
  );
}
