import type { Occasion } from "@prisma/client";
import { isOccasionWithinActiveWindow } from "@/lib/discovery/occasionUtils";

export const EDITORIAL_SEASON_LABELS = {
  UNCLASSIFIED: "Не классифицировано",
  EVERGREEN: "Постоянный материал",
  REVIEW: "Требуется проверка сезона",
  UPCOMING: "Предстоящий сезон",
  EXPIRED: "Сезон завершён",
  INACTIVE: "Повод неактивен",
  CURRENT: "Актуально в сезоне",
  NON_SEASONAL: "Внесезонный повод",
} as const;

export type EditorialSeasonStatus = keyof typeof EDITORIAL_SEASON_LABELS;

/** The editorial queue: an editor has to decide something, or a reader meets a dead link. */
export function needsEditorialAttention(row: {
  editorialSeasonStatus?: EditorialSeasonStatus | null;
  staleReferences?: readonly string[];
}): boolean {
  return row.editorialSeasonStatus === "UNCLASSIFIED" || row.editorialSeasonStatus === "REVIEW" ||
    row.editorialSeasonStatus === "INACTIVE" || (row.staleReferences?.length ?? 0) > 0;
}

/** Administrative status only. Do not change public eligibility or approve content here. */
export function getEditorialSeasonStatus(
  article: {
    status: string;
    publicationType: string;
    occasion: Pick<Occasion, "type" | "isActive" | "startsAt" | "endsAt"> | null;
    seasonReviewedForStart: Date | null;
    evergreenConfirmedAt?: Date | null;
  },
  now: Date,
): EditorialSeasonStatus | null {
  if (article.status !== "PUBLISHED" || article.publicationType === "BREAKING_NEWS") return null;
  const occasion = article.occasion;
  // A null link is publicly evergreen; only an editor's confirmation proves it was a decision.
  if (!occasion) return article.evergreenConfirmedAt ? "EVERGREEN" : "UNCLASSIFIED";
  if (occasion.type === "FAMILY" || !occasion.startsAt || !occasion.endsAt) return "NON_SEASONAL";
  if (!occasion.isActive) return "INACTIVE";
  if (now > occasion.endsAt) return "EXPIRED";
  if (article.seasonReviewedForStart?.getTime() !== occasion.startsAt.getTime()) return "REVIEW";
  if (now < occasion.startsAt) return "UPCOMING";
  return isOccasionWithinActiveWindow(occasion, now) ? "CURRENT" : "INACTIVE";
}
