export const BOOST_OPTION_DEFINITIONS = [
  { id: "BOOST_1_DAY", durationDays: 1, envName: "BOOST_PRICE_1D_BYN" },
  { id: "BOOST_3_DAYS", durationDays: 3, envName: "BOOST_PRICE_3D_BYN" },
  { id: "BOOST_7_DAYS", durationDays: 7, envName: "BOOST_PRICE_7D_BYN" },
] as const;

export type BoostOptionId = (typeof BOOST_OPTION_DEFINITIONS)[number]["id"];

export function isBoostOptionId(value: string): value is BoostOptionId {
  return BOOST_OPTION_DEFINITIONS.some((option) => option.id === value);
}

/**
 * Цена с учётом охвата — одна для окна и для списания.
 * Один регион (или «свой») — базовая цена, каждый следующий +20%, вся Беларусь — вдвое.
 */
export function boostPrice(base: number, targetRegionIds: readonly string[]): number {
  const fifths = targetRegionIds.includes("*") ? 10 : 4 + Math.max(1, targetRegionIds.length);
  return Math.round((base * 100 * fifths) / 5) / 100;
}
