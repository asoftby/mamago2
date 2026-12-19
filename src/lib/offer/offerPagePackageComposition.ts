import type { OfferPageData } from "./offerPageTypes";
import { extractPartyDetails, type PartyCategoryKey } from "@/features/birthday/builder/lib/realCatalog";
import { packageComponentRuleLabel } from "@/lib/birthday/packageComponentRules";

const LEGACY_PARTY_CATEGORY_LABELS: Record<PartyCategoryKey, string> = {
  VENUE: "Площадка", ANIMATOR: "Аниматор", SHOW: "Шоу", MASTER_CLASS: "Мастер-класс",
  CAKE: "Торт", FOOD: "Угощения", DECOR: "Декор", PHOTO: "Фото",
  PROGRAM: "Программа", OTHER: "Услуга для праздника",
};

/** Catalogue order, followed by legacy included categories without a corresponding active component.
 * Like the draft, a legacy item has no configured removal rule and requires agreement to change.
 */
export function projectPackageIncludedItems(rows: readonly {
  id: string; title: string; category: PartyCategoryKey; isOptional: boolean; removalPolicy: string | null;
}[], details: unknown): NonNullable<OfferPageData["packageComposition"]>["included"] {
  const included = rows.filter(row => !row.isOptional);
  const represented = new Set(included.map(row => row.category));
  const legacyCategories = extractPartyDetails(details, rows).includedCategories.filter(category => !represented.has(category));
  return [
    ...included.map(row => ({ id: row.id, title: row.title, ruleLabel: packageComponentRuleLabel(row.removalPolicy) })),
    ...legacyCategories.map(category => ({ id: `legacy:${category}`, title: LEGACY_PARTY_CATEGORY_LABELS[category], ruleLabel: packageComponentRuleLabel(null) })),
  ];
}
