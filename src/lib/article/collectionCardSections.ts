import type { OfferPageData } from "@/lib/offer/offerPageTypes";
import type { DayScheduleItem } from "@/lib/offer/campDaySchedule";

/** `timeline` — распорядок дня: тот же список строк, но рисуется лентой времени. */
export type CollectionCardSection = { id: string; title: string; lines: string[]; timeline?: DayScheduleItem[] };
const clean = (text: unknown): string | null => {
  if (typeof text !== "string") return null;
  const value = text.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  return value || null;
};
const section = (id: string, title: string, values: unknown[]): CollectionCardSection | null => {
  const lines = [...new Set(values.map(clean).filter((v): v is string => v !== null))];
  return lines.length ? { id, title, lines } : null;
};
const daySection = (items: DayScheduleItem[] = []): CollectionCardSection | null =>
  items.length ? { id: "day", title: "Расписание дня", lines: items.map((i) => [i.time, i.title].filter(Boolean).join(" · ")), timeline: items } : null;
const join = (...parts: unknown[]) => parts.filter(Boolean).join(" · ");
const paragraphs = (html: string | undefined) => (html ?? "").split(/<\/(?:p|li|h\d)>|<br\s*\/?>|\n+/);

/**
 * Всё, что известно о предложении, чтобы решить прямо в статье.
 * Порядок один для всех типов; пустые разделы не показываются.
 */
export function buildCollectionOfferSections(page: OfferPageData, packageParts: readonly { title: string; isOptional: boolean }[] = []): CollectionCardSection[] {
  const accommodation = page.accommodation;
  const schedule = page.schedule?.items ?? [];
  const party = page.partyTexts ?? {};
  const about = section("about", "Описание", page.about?.length ? page.about.flatMap(paragraphs) : paragraphs(page.description));
  const sections: Array<CollectionCardSection | null> = [
    about ?? section("about", "Описание", [page.shortDescription]),
    // Состав пакета карточка показывает отдельно: здесь только если его нет.
    page.packageComposition?.included.length ? null
      : section("included", "Что входит", packageParts.length
        ? packageParts.map((p) => `${p.title}${p.isOptional ? " (дополнительно)" : ""}`)
        : paragraphs(party.included)),
    section("details", "Детали", [...page.metaGrid.map((m) => `${m.label}: ${m.value}`), ...(page.partyServiceDetails ?? []).map((d) => `${d.label}: ${d.value}`)]),
    section("program", "Программа и особенности", [...paragraphs(party.program), ...(page.perks ?? []).map((p) => join(p.stat, p.label))]),
    section("schedule", page.schedule?.type === "shifts" ? "Смены" : "Расписание", schedule.map((x) => join(
      x.title || x.groupName, [x.days, x.time].filter(Boolean).join(" "), [x.dateFrom, x.dateTo].filter(Boolean).join(" — "),
      x.duration, x.price, x.spotsLeft != null ? `Осталось мест: ${x.spotsLeft}` : null,
    ))),
    daySection(page.daySchedule),
    section("prices", "Цены", [...(page.pricing.options ?? []).map((p) => join(p.title, p.price, p.description)), page.pricing.priceCaption]),
    section("promo", "Акция", [page.pricing.promotionText, page.pricing.promotionSubtitle, ...(page.pricing.discounts ?? []).map((d) => join(d.rate, d.label))]),
    section("accommodation", "Проживание и питание", [accommodation?.type, accommodation?.address, accommodation?.rooms, accommodation?.conditions, accommodation?.mealInfo]),
    section("bring", "Что взять с собой", [accommodation?.whatToBring]),
    section("hours", "Режим работы", [...(page.openingHours?.lines ?? []), ...(page.openingHours?.closedDates ?? [])]),
    // FAQ answers are not automatically contractual booking conditions.
    section("terms", "Важно", [page.cta.instructions, ...paragraphs(party.note)]),
    section("prepayment", "Предоплата", paragraphs(party.prepaymentTerms)),
    section("cancellation", "Отмена и перенос", paragraphs(party.cancellationTerms)),
    section("faq", "Вопросы и ответы", (page.faqItems ?? []).map((f) => `${f.question} — ${f.answer}`)),
    section("address", "Где", [page.place?.address, page.place?.metro ? `м. ${page.place.metro}` : null]),
  ];
  return sections.filter((s): s is CollectionCardSection => s !== null);
}
