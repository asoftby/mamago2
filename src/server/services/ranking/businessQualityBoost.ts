/**
 * Business Quality Boost — Ranking Integration Layer
 *
 * Мягкий multiplier по репутации бизнеса (lib/business/reputation), не выше 1.10:
 * score 0 → 1.00, 50 → 1.05, 100 → 1.10. Только ленты подборок; score клиенту не передаётся.
 */

/** Максимальный multiplier (cap) */
const MAX_BOOST_MULTIPLIER = 1.10;

export async function getBusinessQualityBoostMap(
  businessIds: string[],
): Promise<Map<string, number>> {
  const { getReputationMap } = await import("@/server/services/business/businessReputation");
  const reputations = await getReputationMap([...new Set(businessIds)]);
  return new Map([...reputations].map(([id, { score }]) =>
    [id, Math.round((1 + (score / 100) * (MAX_BOOST_MULTIPLIER - 1)) * 1000) / 1000]));
}

// ─── Apply helper ─────────────────────────────────────────────────────────────

/**
 * Применяет quality boost к базовому score.
 *
 * Используется в feed-сортировке:
 *   const finalScore = applyBusinessQualityBoost(baseEngagementScore, multiplier);
 *
 * Safeguards:
 *   - multiplier capped at MAX_BOOST_MULTIPLIER (1.10)
 *   - multiplier floor at 1.0 (no penalty)
 *   - integer result (engagement scores are integers)
 *
 * @param baseScore    Текущий engagement score (может быть 0)
 * @param multiplier   Из getBusinessQualityBoostMap (1.0–1.10)
 * @returns            Скорректированный score
 */
export function applyBusinessQualityBoost(
  baseScore: number,
  multiplier: number,
): number {
  // Safeguard: clamp multiplier
  const safeMultiplier = Math.min(MAX_BOOST_MULTIPLIER, Math.max(1.0, multiplier));

  if (safeMultiplier === 1.0) return baseScore;

  // For zero base scores: add a small flat bonus so quality businesses
  // aren't stuck at 0 when they have no engagement yet.
  // Flat bonus = (multiplier - 1.0) * 10 → max +1 point at 1.10
  const effective = baseScore > 0
    ? Math.round(baseScore * safeMultiplier)
    : Math.round((safeMultiplier - 1.0) * 10);

  return effective;
}

/**
 * Applies the existing time-bound publication Boost as a ranking signal.
 * Callers must build the eligible candidate pool first; this function never
 * changes visibility, city, age or date eligibility.
 */
export type PublicationBoostLevel = "NONE" | "FREE" | "PAID";

/**
 * Paid and free Boosts must not share the same +1000 rank signal.
 * Payment is stronger, while free is a bounded discovery nudge only.
 */
export function getPublicationBoostLevel(
  boosts: readonly { isFreeDaily: boolean }[],
): PublicationBoostLevel {
  if (boosts.some((boost) => !boost.isFreeDaily)) return "PAID";
  if (boosts.some((boost) => boost.isFreeDaily)) return "FREE";
  return "NONE";
}

export function applyActivePublicationBoost(
  baseScore: number,
  level: PublicationBoostLevel,
  qualityMultiplier: number,
): number {
  if (level === "PAID") return baseScore + 1000;
  if (level === "FREE") return baseScore + 6;
  return applyBusinessQualityBoost(baseScore, qualityMultiplier);
}
