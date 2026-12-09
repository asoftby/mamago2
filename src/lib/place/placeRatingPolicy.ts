import { MIN_PUBLIC_FEEDBACK_COUNT } from "@/lib/feedback/model";
export type PlaceRatingSummary = { value: number; count: number; source: "MAMAGO" | "GOOGLE" };
/** Never blend external and native ratings or infer a Google average from selected texts. */
export function selectPlaceRatingSummary(input: { mamagoAverage: number | null; mamagoCount: number; googleRating: number | null; googleUserRatingsTotal: number | null }): PlaceRatingSummary | null {
  if (input.mamagoAverage != null && input.mamagoCount >= MIN_PUBLIC_FEEDBACK_COUNT) return { value: input.mamagoAverage, count: input.mamagoCount, source: "MAMAGO" };
  if (input.googleRating != null && input.googleUserRatingsTotal != null && input.googleUserRatingsTotal > 0) return { value: input.googleRating, count: input.googleUserRatingsTotal, source: "GOOGLE" };
  return null;
}
