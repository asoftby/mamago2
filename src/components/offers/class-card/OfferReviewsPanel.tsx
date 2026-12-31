import { ChevronRight, Star } from "@/components/icons/solar";
import { formatPublicReviewDate } from "@/components/event-page/EventFeedbackReviewCard";
import type { ClassCardReviews } from "@/lib/offers/classCard";
import { pluralRu } from "@/lib/offers/classDisplay";

/** Вместо id группы: в карточке открыта панель отзывов. */
export const REVIEWS_PANEL_ID = "reviews";

const countLabel = (count: number) => pluralRu(count, "отзыв", "отзыва", "отзывов");
const ratingLabel = (value: number) => value.toFixed(1).replace(".", ",");

/** Строка «Отзывы» в карточке. Показывается, только когда есть опубликованные отзывы. */
export function OfferReviewsRow({ reviews, onOpen }: { reviews: ClassCardReviews; onOpen: () => void }) {
  return (
    <button
      type="button"
      data-class-group={REVIEWS_PANEL_ID}
      onClick={onOpen}
      className="flex w-full items-center gap-3 rounded-2xl border border-border/60 bg-background p-4 text-left transition-colors hover:border-foreground/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold text-foreground">Отзывы</span>
        <span className="mt-0.5 flex items-center gap-1.5 text-[13px] text-muted-foreground">
          <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-hidden />
          {reviews.average !== null ? `${ratingLabel(reviews.average)} · ` : ""}{countLabel(reviews.count)}
        </span>
      </span>
      <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
    </button>
  );
}

export function OfferReviewsList({ reviews }: { reviews: ClassCardReviews }) {
  return (
    <>
      <div>
        {reviews.average !== null ? (
          <p className="flex items-center gap-2 text-4xl font-semibold">
            <Star className="h-8 w-8 fill-amber-400 text-amber-400" aria-hidden />{ratingLabel(reviews.average)}
          </p>
        ) : null}
        <p className="text-[13px] text-muted-foreground">{countLabel(reviews.count)}</p>
      </div>
      <ul className="space-y-3">
        {reviews.items.map((review) => (
          <li key={review.id} className="space-y-2 rounded-2xl border border-border/60 p-4">
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-[15px] font-semibold">Пользователь mamaGo</p>
              {review.date ? <p className="shrink-0 text-[13px] text-muted-foreground">{formatPublicReviewDate(review.date)}</p> : null}
            </div>
            <p className="flex gap-0.5" role="img" aria-label={`Оценка ${review.rating} из 5`}>
              {[1, 2, 3, 4, 5].map((star) => (
                <Star key={star} className={star <= review.rating ? "h-4 w-4 fill-amber-400 text-amber-400" : "h-4 w-4 text-muted-foreground/40"} aria-hidden />
              ))}
            </p>
            {review.text ? <p className="whitespace-pre-line break-words text-[15px] leading-relaxed">{review.text}</p> : null}
            {review.businessReply ? (
              <div className="rounded-xl bg-muted/50 p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Ответ организатора</p>
                <p className="mt-1 whitespace-pre-line break-words text-sm">{review.businessReply}</p>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </>
  );
}
