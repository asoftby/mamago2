import type { Occasion } from "@prisma/client";
import { isOccasionWithinActiveWindow } from "@/lib/discovery/occasionUtils";

export const EDITORIAL_SEASON_LABELS = {
  UNCLASSIFIED: "Без повода",
  REVIEW: "Требуется проверка сезона",
  UPCOMING: "Предстоящий сезон",
  EXPIRED: "Сезон завершён",
  INACTIVE: "Повод неактивен",
  CURRENT: "Актуально в сезоне",
  NON_SEASONAL: "Внесезонный повод",
} as const;

export type EditorialSeasonStatus = keyof typeof EDITORIAL_SEASON_LABELS;

/** Administrative status only. Do not change public eligibility or approve content here. */
export function getEditorialSeasonStatus(
  article: {
    status: string;
    publicationType: string;
    occasion: Pick<Occasion, "type" | "isActive" | "startsAt" | "endsAt"> | null;
    seasonReviewedForStart: Date | null;
  },
  now: Date,
): EditorialSeasonStatus | null {
  if (article.status !== "PUBLISHED" || article.publicationType === "BREAKING_NEWS") return null;
  const occasion = article.occasion;
  // A null link is currently publicly evergreen; it does not prove editorial classification.
  if (!occasion) return "UNCLASSIFIED";
  if (occasion.type === "FAMILY" || !occasion.startsAt || !occasion.endsAt) return "NON_SEASONAL";
  if (!occasion.isActive) return "INACTIVE";
  if (now > occasion.endsAt) return "EXPIRED";
  if (article.seasonReviewedForStart?.getTime() !== occasion.startsAt.getTime()) return "REVIEW";
  if (now < occasion.startsAt) return "UPCOMING";
  return isOccasionWithinActiveWindow(occasion, now) ? "CURRENT" : "INACTIVE";
}
