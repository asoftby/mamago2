import { loadPublicReviews } from "@/server/services/feedback/publicEventReviews.service";
import { PublicationReviewsSection, type PublicationReview } from "@/components/publication-page/PublicationReviewsSection";
import { EventReviewsCard } from "./EventReviewsCard";

export async function PublicEventReviews({ eventId, targetType = "EVENT" }: { eventId: string; targetType?: "EVENT" | "OFFER" }) {
  const result = await loadPublicReviews(targetType, eventId).catch(error => {
    console.error("[event-reviews] public read failed", error);
    return null;
  });
  if (!result?.reviews.length) return null;
  const reviews: PublicationReview[] = result.reviews.map(review => ({
    id: review.id,
    source: "MAMAGO",
    isPublicReview: true,
    authorName: "Пользователь mamaGo",
    rating: review.rating,
    text: review.text,
    publishedAt: review.date || null,
    ownerReplyText: review.businessReply,
  }));
  if (targetType === "EVENT") {
    return <EventReviewsCard reviews={reviews} eventId={eventId} rating={result.average ?? undefined} count={result.count} />;
  }
  return <PublicationReviewsSection
    reviews={reviews}
    placeId={`${targetType.toLowerCase()}-${eventId}`}
    title={targetType === "OFFER" ? "Отзывы о предложении" : "Отзывы о событии"}
    replyLabel="Ответ организатора"
    subjectLabel={targetType === "OFFER" ? "предложении" : "событии"}
    rating={result.average ?? undefined}
    reviewCount={result.average === null ? undefined : result.count}
    legacyMode
  />;
}
