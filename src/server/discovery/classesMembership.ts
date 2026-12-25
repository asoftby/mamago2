import type { Prisma } from "@prisma/client";
import { zonedDateKey } from "@/lib/stories/ranges";
import { DEFAULT_TZ } from "@/server/geo/geoConstants";

/**
 * «Занятия» lists regular and one-off classes only. Place visits belong to
 * «Куда пойти», parties to «Праздники», and camps wait for their own «Каникулы»
 * tab. A one-off class keeps the legacy EVENT kind (`mapProductTypeToLegacyKind`)
 * and the other types share SERVICE, so `kind` alone cannot decide. Untyped legacy
 * services stay here unless they carry a camp programme.
 */
export function buildClassesMembershipWhere(now: Date): Prisma.OfferWhereInput {
  const today = new Date(`${zonedDateKey(now, DEFAULT_TZ)}T00:00:00Z`);
  return {
    OR: [
      {
        kind: "SERVICE",
        OR: [{ productType: "REGULAR_ACTIVITY" }, { productType: null, campProgramType: null }],
        // A course leaves the catalogue once every group has ended. Sessions cannot tell:
        // regular classes create them only when a place is reserved.
        NOT: {
          offerBooking: {
            rules: { some: {}, none: { OR: [{ validTo: null }, { validTo: { gte: today } }] } },
          },
        },
      },
      {
        productType: "ONE_TIME_ACTIVITY",
        // A one-off class leaves the catalogue once every date has passed.
        OR: [{ sessions: { none: {} } }, { sessions: { some: { startAt: { gt: now }, isCancelled: false } } }],
      },
    ],
  };
}
