export const REVIEW_TARGET_TYPES = ["EVENT", "PLACE", "OFFER"] as const;
export type ReviewTargetType = (typeof REVIEW_TARGET_TYPES)[number];
export function reviewConflictMessage(status: string) {
  if (status === "PENDING") return "Ваш предыдущий отзыв уже на модерации. Изменения не сохранены.";
  if (status === "PUBLISHED") return "Ваш предыдущий отзыв уже опубликован. Изменения не сохранены.";
  return "Отзыв изменился. Обновите страницу и попробуйте ещё раз.";
}

export const PUBLIC_REVIEW_KEY = "public-review";
export function isReviewTargetType(value: unknown): value is ReviewTargetType {
  return REVIEW_TARGET_TYPES.some(type => type === value);
}
export function planReviewTarget(item: { activityId?: string | null; placeId?: string | null; offerId?: string | null }): { type: ReviewTargetType; id: string } | null {
  // An event/offer may also have a venue; its experience belongs to the event/offer, not the venue.
  if (item.activityId) return { type: "EVENT", id: item.activityId };
  if (item.offerId) return { type: "OFFER", id: item.offerId };
  if (item.placeId) return { type: "PLACE", id: item.placeId };
  return null;
}
