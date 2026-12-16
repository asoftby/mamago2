import type { Prisma } from "@prisma/client";

export const scheduleTitleSelect = {
  title: true,
  activity: { select: { title: true } }, offer: { select: { title: true } },
  place: { select: { title: true } }, route: { select: { title: true } }, article: { select: { title: true } },
} satisfies Prisma.PlanItemSelect;

type TitleRow = Prisma.PlanItemGetPayload<{ select: typeof scheduleTitleSelect }>;

export function scheduleEntryTitle(item: TitleRow): string {
  return item.title?.trim() || item.activity?.title || item.offer?.title || item.place?.title || item.route?.title || item.article?.title || "Запись в плане";
}

/** Same visible-space normalization as the weekly card, case insensitive. */
export function scheduleTitleKey(title: string): string {
  return title.normalize("NFKC").replace(/\s+/gu, " ").trim().toLocaleLowerCase("ru-RU");
}
