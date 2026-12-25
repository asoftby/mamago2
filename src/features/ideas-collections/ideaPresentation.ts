import { formatRuShortDayMonthRange } from "@/lib/formatters/date";
import type { IdeaItem } from "@/app/(public)/me/ideas/types";

/** Тип идеи для кикера карточки: «Статья · Каникулы». */
export function ideaKindLabel(idea: IdeaItem): string {
  switch (idea.ideaType) {
    case "ARTICLE":
      return "Статья";
    case "ROUTE":
      return "Маршрут";
    case "OFFER":
      if (idea.activity.campProgramType) return "Лагерь";
      return idea.activity.kind === "CLASS" ? "Занятие" : "Предложение";
    default:
      return idea.activity.type === "PLACE" ? "Место" : "Событие";
  }
}

/** Вторая строка карточки (mono): дата и место/адрес. */
export function ideaMetaLine(idea: IdeaItem): string | null {
  const a = idea.activity;
  const date =
    idea.ideaType === "ACTIVITY" && a.dateStart
      ? formatRuShortDayMonthRange(a.dateStart, a.dateEnd ?? null)
      : idea.ideaType === "OFFER"
        ? (a.dateLabel ?? null)
        : null;
  const place = a.placeTitle ?? a.addressLabel ?? null;
  return [date, place].filter(Boolean).join(" · ") || null;
}

export function isPastIdea(idea: IdeaItem): boolean {
  return idea.ideaType === "ACTIVITY" && idea.activity.temporalState === "PAST";
}

/** Цена как на карточках сервиса; нет данных — нет строки. */
export function ideaPriceLine(idea: IdeaItem): string | null {
  const price = idea.activity.priceFrom;
  if (price === 0) return "Бесплатно";
  return price != null ? `от ${price} BYN` : null;
}
