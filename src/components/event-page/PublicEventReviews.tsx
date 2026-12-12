import { loadPublicReviews } from "@/server/services/feedback/publicEventReviews.service";
import { PublicationSection } from "@/components/publication-page/PublicationSection";
import { EventFeedbackReviewCard, formatPublicReviewDate } from "./EventFeedbackReviewCard";

export async function PublicEventReviews({ eventId, targetType = "EVENT" }: { eventId: string; targetType?: "EVENT" | "OFFER" }) {
  const result = await loadPublicReviews(targetType, eventId).catch(error => {
    console.error("[event-reviews] public read failed", error);
    return null;
  });
  if (!result?.count) return null;
  return <PublicationSection className="space-y-4 py-8 md:py-12">
    <h2 className="text-2xl font-semibold">Отзывы</h2>
    {result.average !== null ? <p className="text-sm font-medium">★ {result.average.toLocaleString("ru-RU", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} · оценок: {result.count}</p> : null}
    <div className="grid gap-3 sm:grid-cols-2">
      {result.reviews.map(review => <EventFeedbackReviewCard key={review.id} rating={review.rating} text={review.text} date={review.date ? formatPublicReviewDate(review.date) : ""} />)}
    </div>
  </PublicationSection>;
}
