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

export type IdeaSort = "new" | "az" | "big";

/** Порядок коллекций: новые сверху, по алфавиту или по числу идей. */
export function sortCollections<T extends { title: string; count: number }>(collections: T[], sort: IdeaSort): T[] {
  const newest = [...collections].reverse();
  if (sort === "az") return newest.sort((a, b) => a.title.localeCompare(b.title, "ru"));
  return sort === "big" ? newest.sort((a, b) => b.count - a.count) : newest;
}

/** Идеи уже идут от новых к старым; прошедшие всегда остаются в конце. */
export function sortIdeas(ideas: IdeaItem[], sort: IdeaSort): IdeaItem[] {
  if (sort !== "az") return ideas;
  return [...ideas].sort((a, b) => Number(isPastIdea(a)) - Number(isPastIdea(b)) || a.activity.title.localeCompare(b.activity.title, "ru"));
}

/** Цена как на карточках сервиса; нет данных — нет строки. */
export function ideaPriceLine(idea: IdeaItem): string | null {
  const price = idea.activity.priceFrom;
  if (price === 0) return "Бесплатно";
  return price != null ? `от ${price} BYN` : null;
}
