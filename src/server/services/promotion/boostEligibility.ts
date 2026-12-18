import type { Prisma } from "@prisma/client";
import { isPublicReleaseFeatureEnabled } from "@/lib/release/publicReleaseScope";
import { getPublicPublishedOfferWhere } from "@/server/public/publicContentVisibility";

/**
 * Boost v1 is delivered through classesDiscoveryFeed, not the Birthday or
 * Camps catalog. Legacy SERVICE offers without productType remain discoverable.
 * PARTY_PACKAGE and other unsupported product types must not be sold a Boost
 * until their own ranked catalog delivery is implemented.
 */
export { isBoostableOfferProductType } from "@/lib/promotion/boostableOfferTypes";

type Env = Record<string, string | undefined>;

/**
 * An Offer Boost has a public surface only while the «Занятия» catalogue is
 * public (AUDIT LX-03). Outside that release scope a paid or free Offer Boost
 * would be charged or consumed without a single impression, so every server
 * path must refuse it. Event Boost is unaffected.
 */
export function isOfferBoostSurfacePublic(env: Env = process.env): boolean {
  return isPublicReleaseFeatureEnabled("classes", env);
}

export const OFFER_BOOST_SURFACE_UNAVAILABLE_REASON =
  "Boost предложений начнёт работать после запуска раздела «Занятия»";

export function getBoostablePublishedOfferWhere(
  now = new Date(),
  env: Env = process.env,
): Prisma.OfferWhereInput {
  if (!isOfferBoostSurfacePublic(env)) {
    // Matches no row: purchase, free Boost and candidate lists all fail closed.
    return { id: { in: [] } };
  }
  return {
    AND: [
      getPublicPublishedOfferWhere(now),
      { kind: "SERVICE" },
      {
        OR: [
          { productType: null },
          { productType: { in: ["ONE_TIME_ACTIVITY", "REGULAR_ACTIVITY"] } },
        ],
      },
    ],
  };
}
