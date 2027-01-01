export type PartyCategoryKey = "VENUE" | "ANIMATOR" | "SHOW" | "MASTER_CLASS" | "CAKE" | "FOOD" | "DECOR" | "PHOTO" | "PROGRAM" | "OTHER";
export type BirthdayCatalogItem = {
  id: string;
  slug?: string | null;
  title: string;
  productType: "PARTY_SERVICE" | "PARTY_PACKAGE";
  category: PartyCategoryKey | null;
  /** Есть ли на карточке кнопка «Записаться», см. loadBookableOfferIds. */
  bookable?: boolean;
  businessId: string;
  businessName: string;
  placeId: string;
  placeTitle: string;
  coverImage: string | null;
  /** Показ на карточке: рейтинг и адрес площадки, описание, видео и названия того, что входит. */
  rating?: { value: number; count: number; source: "MAMAGO" | "GOOGLE" } | null;
  address?: string | null;
  description?: string | null;
  videoUrl?: string | null;
  includedTitles?: string[];
  /** Строки поля «Программа праздника» из кабинета бизнеса. */
  program?: string[];
  interestSlugs?: string[];
  priceFrom: number | null;
  priceMode: string;
  currency: string;
  ageMinMonths: number | null;
  ageMaxMonths: number | null;
  minChildren: number | null;
  maxChildren: number | null;
  locationType: "ON_SITE" | "OFF_SITE" | "BOTH" | null;
  includedCategories: PartyCategoryKey[];
  packageAddons?: import("./packageAddons").PublicPackageAddon[];
  packageAddonRevision?: string | null;
  prepaymentTerms: string | null;
  cancellationTerms: string | null;
};
const categories = new Set<PartyCategoryKey>([
  "VENUE", "ANIMATOR", "SHOW", "MASTER_CLASS", "CAKE",
  "FOOD", "DECOR", "PHOTO", "PROGRAM", "OTHER",
]);
export function extractPartyDetails(details: unknown, components: readonly {
  category: PartyCategoryKey; isOptional: boolean;
}[]): Pick<BirthdayCatalogItem, "includedCategories" | "prepaymentTerms" | "cancellationTerms"> {
  const d = details && typeof details === "object" && !Array.isArray(details)
    ? details as Record<string, unknown> : {};
  const included = Array.isArray(d.includedCategories) ? d.includedCategories : [];
  const selected = included.filter((v): v is PartyCategoryKey =>
    typeof v === "string" && categories.has(v as PartyCategoryKey));
  const mandatory = components.filter((v) => !v.isOptional).map((v) => v.category);
  const stringOrNull = (v: unknown) => typeof v === "string" && v.trim() ? v.trim() : null;
  return {
    includedCategories: Array.from(new Set([...selected, ...mandatory])),
    prepaymentTerms: stringOrNull(d.prepaymentTerms),
    cancellationTerms: stringOrNull(d.cancellationTerms),
  };
}
export function matchesBirthdayRequirements(item: BirthdayCatalogItem, q: {
  ageMonths?: number | null; children?: number | null; maxBudget?: number | null;
  /** Guest group as a range; the offer is kept when its capacity overlaps it. */
  childrenMin?: number | null; childrenMax?: number | null;
}): boolean {
  if (q.ageMonths != null && (
    (item.ageMinMonths != null && q.ageMonths < item.ageMinMonths) ||
    (item.ageMaxMonths != null && q.ageMonths > item.ageMaxMonths)
  )) return false;
  if (q.children != null && (
    (item.minChildren != null && q.children < item.minChildren) ||
    (item.maxChildren != null && q.children > item.maxChildren)
  )) return false;
  if (q.childrenMin != null && item.maxChildren != null && item.maxChildren < q.childrenMin) return false;
  if (q.childrenMax != null && item.minChildren != null && item.minChildren > q.childrenMax) return false;
  if (q.maxBudget != null && item.priceFrom != null && item.priceFrom > q.maxBudget) return false;
  return true;
}

/** ON_REQUEST / NONE / UNKNOWN keep a stale number in the DB; it must not surface as a price. */
export function publicPriceFrom(priceMode: string, priceFrom: number | null): number | null {
  if (priceMode === "FREE") return 0;
  if (priceMode === "ON_REQUEST" || priceMode === "NONE" || priceMode === "UNKNOWN") return null;
  return priceFrom !== null && Number.isFinite(priceFrom) && priceFrom >= 0 ? priceFrom : null;
}

/** Программа пишется одним текстом: каждая непустая строка — шаг сценария. */
export function programSteps(details: unknown): string[] {
  const program = details && typeof details === "object" && !Array.isArray(details)
    ? (details as Record<string, unknown>).program : null;
  return typeof program === "string" ? program.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).slice(0, 30) : [];
}
