import type { AgePolicy } from "@prisma/client";
import { AGE_GROUPS } from "@/features/filters/age/ageGroups";
import { ageMonthsIntervalAt, type ChildBirthRecord } from "@/lib/child/birth";
import { composePromotedCards } from "@/lib/discovery/promotionComposition";
import { rankForFamily } from "@/lib/discovery/rankForFamily";
import { MAX_INTEREST_MATCHES } from "@/server/services/recommendations/rankingSignals";

/** Public signals only: this shape is stored in the shared listing cache. */
export type RankableClass = {
  id: string;
  isPromoted: boolean;
  isFreeBoosted: boolean;
  /** Занятие только онлайн без места: ниже местных с тем же соответствием возрасту. */
  isPlaceless: boolean;
  agePolicy: AgePolicy;
  ageMinMonths: number | null;
  ageMaxMonths: number | null;
  interestSlugs: string[];
  publishedAt: string | null;
};

export type ClassesAudience = {
  children: ReadonlyArray<ChildBirthRecord & { interestSlugs: readonly string[] }>;
  /** Age groups picked in the filter; they replace the family's own ages. */
  ageGroups: readonly string[];
};

export const GUEST_AUDIENCE: ClassesAudience = { children: [], ageGroups: [] };

/** 2 = fits, 1 = age unknown, 0 = does not fit. */
type AgeTier = 0 | 1 | 2;
type AgeInterval = { min: number; max: number };

function ageTier(offer: RankableClass, ages: ReadonlyArray<AgeInterval | null>, wantsAdult: boolean): AgeTier {
  if (offer.agePolicy === "ADULT_ONLY") return wantsAdult ? 2 : 0;
  if (offer.agePolicy === "UNRESTRICTED") return 2;
  if (offer.agePolicy === "UNKNOWN" || (offer.ageMinMonths == null && offer.ageMaxMonths == null)) return 1;
  const min = offer.ageMinMonths ?? 0;
  const max = offer.ageMaxMonths ?? Infinity;
  if (ages.some((age) => age !== null && age.min <= max && age.max >= min)) return 2;
  return ages.some((age) => age === null) ? 1 : 0;
}

/**
 * Order of «Занятия»: age fit, local before online-only without a place, then the child's interests, then freshness.
 *
 * It only reorders: membership stays with the public listing (see rankForFamily).
 * Boost keeps its slots inside an age tier, so a paid class that does not fit the
 * child never rises above the ones that do.
 */
export function rankClasses<T extends RankableClass>(offers: readonly T[], audience: ClassesAudience, now: Date): T[] {
  const groups = AGE_GROUPS.filter((group) => audience.ageGroups.includes(group.value));
  const ages: Array<AgeInterval | null> = groups.length > 0
    // Range ends touch (3–5, 5–7), so the upper end is exclusive.
    ? groups.map((group) => ({ min: group.minMonths, max: (group.maxMonths ?? Infinity) - 1 }))
    : audience.children.map((child) => ageMonthsIntervalAt(child, now));
  const wantsAdult = groups.some((group) => group.value === "18+");
  const interests = new Set(audience.children.flatMap((child) => child.interestSlugs));

  const tiers = new Map(offers.map((offer) => [offer.id, ages.length > 0 ? ageTier(offer, ages, wantsAdult) : 0]));
  const newestFirst = [...offers].sort((a, b) =>
    (b.publishedAt ?? "").localeCompare(a.publishedAt ?? "") || b.id.localeCompare(a.id));
  const ranked = rankForFamily(newestFirst, (offer) =>
    ((tiers.get(offer.id) ?? 0) * 2 + (offer.isPlaceless ? 0 : 1)) * (MAX_INTEREST_MATCHES + 1)
      + Math.min(new Set(offer.interestSlugs.filter((slug) => interests.has(slug))).size, MAX_INTEREST_MATCHES));
  return composePromotedCards(ranked, (offer) => `${tiers.get(offer.id)}:${offer.isPlaceless}`, (offer) => offer.isFreeBoosted);
}
