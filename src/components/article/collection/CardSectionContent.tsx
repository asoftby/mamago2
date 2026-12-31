import { DaySchedule } from "@/components/offers/DaySchedule";
import type { CollectionCardSection } from "@/lib/article/collectionCardSections";

/** Содержимое раскрывающегося раздела карточки предложения в статье. */
export function CardSectionContent({ section }: { section: CollectionCardSection }) {
  if (section.timeline) return <DaySchedule items={section.timeline} />;
  return <ul className="m-0 list-disc space-y-1 pl-5">{section.lines.map((line, i) => <li key={`${section.id}-${i}`}>{line}</li>)}</ul>;
}
