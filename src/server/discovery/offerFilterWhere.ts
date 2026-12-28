import type { Prisma } from "@prisma/client";
import { selectedAgeValuesToRanges } from "@/server/discovery/ageMapping";

const NUMERIC_PRICE_MODES = ["FREE", "EXACT", "FROM", "RANGE"] as const;

type CanonicalOfferPriceFilter = {
  free?: boolean;
  priceMin?: number | null;
  priceMax?: number | null;
};

/** Offer filters shared by the classes and birthday feeds. */
export function buildCanonicalOfferPriceWhere(
  input: CanonicalOfferPriceFilter,
): Prisma.OfferWhereInput | null {
  if (input.free) return { priceMode: "FREE" };
  const bound = (value: number | null | undefined) => (value != null && Number.isFinite(value) && value >= 0 ? value : null);
  const min = bound(input.priceMin);
  const max = bound(input.priceMax);
  if (min == null && max == null) return null;
  return {
    priceMode: { in: [...NUMERIC_PRICE_MODES] },
    priceFrom: { ...(min == null ? {} : { gte: min }), ...(max == null ? {} : { lte: max }) },
  };
}

/** A class fits when its age range overlaps any chosen group; an unset bound is open. */
export function buildClassesAgeWhere(age: string[]): Prisma.OfferWhereInput | null {
  const ranges = selectedAgeValuesToRanges(age);
  if (ranges.length === 0) return null;
  return {
    ...(ranges.some((range) => range.maxMonths == null) ? {} : { agePolicy: { not: "ADULT_ONLY" } }),
    OR: ranges.map((range) => ({
      AND: [
        ...(range.maxMonths == null ? [] : [{ OR: [{ ageMinMonths: null }, { ageMinMonths: { lt: range.maxMonths } }] }]),
        { OR: [{ ageMaxMonths: null }, { ageMaxMonths: { gt: range.minMonths } }] },
      ],
    })),
  };
}
