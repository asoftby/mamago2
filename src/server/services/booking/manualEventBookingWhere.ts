import type { Prisma } from "@prisma/client";
import { getPublicActivityDetailWhere } from "@/server/public/publicContentVisibility";

/** Only the persisted recipient can manually book its published event. */
export function manualEventBookingWhere(businessId: string): Prisma.ActivityWhereInput {
  return {
    ...getPublicActivityDetailWhere(), type: "EVENT", businessId,
    bookingEnabled: true,
    bookingMode: { in: ["REQUEST_ONLY", "USE_PUBLICATION_SLOTS", "USE_PUBLICATION_DATES"] },
  };
}
