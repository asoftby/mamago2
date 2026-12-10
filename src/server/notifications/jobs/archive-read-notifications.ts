import "server-only";

import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";

const RETENTION_MS = 14 * 24 * 60 * 60 * 1000;
const BATCH_SIZE = 500;

// Action types without a reliable resolution signal must remain accessible.
// Bookings have a canonical status and are handled separately below.
const MANUAL_REVIEW_TYPES = [
  "BUSINESS_ACTION_REQUIRED", "BUSINESS_NEEDS_INFO", "ADMIN_MODERATION_ITEM_CREATED",
  "BUSINESS_APPLICATION_CREATED", "PLACE_NEEDS_CHANGES", "PLACE_UPDATE_NEEDS_REVISION",
  "PLACE_IMPROVEMENT_REQUESTED", "ACTIVITY_NEEDS_CHANGES", "OFFER_NEEDS_CHANGES", "LEAD_CREATED",
];
const BOOKING_ACTION_TYPES = ["BOOKING_CREATED", "BOOKING_REQUEST", "BOOKING_STALE", "BOOKING_NEEDS_ATTENTION"];
const ONBOARDING_IDS = ["VERIFY_EMAIL", "CONNECT_TELEGRAM", "VERIFY_PHONE"];

/** One bounded, atomic PostgreSQL batch. Protected rows cannot starve the
 * queue; concurrent runs skip locked rows. No deletion and no per-user queries.
 */
export async function archiveExpiredReadNotifications(now = new Date()) {
  const cutoff = new Date(now.getTime() - RETENTION_MS);
  const archivedCount = await prisma.$executeRaw`
    WITH eligible AS (
      SELECT n.id FROM "Notification" n
      WHERE n."archivedAt" IS NULL AND n."readAt" IS NOT NULL
        AND n."createdAt" < ${cutoff}
        AND n.type::text NOT IN (${Prisma.join(MANUAL_REVIEW_TYPES)})
        AND NOT (
          n.type::text = 'SYSTEM' AND (
            COALESCE(n."entityId", '') IN (${Prisma.join(ONBOARDING_IDS)})
            OR COALESCE(n.metadata->>'kind', '') IN (${Prisma.join(ONBOARDING_IDS)})
          )
        )
        AND (
          n.type::text NOT IN (${Prisma.join(BOOKING_ACTION_TYPES)})
          OR EXISTS (
            SELECT 1 FROM "BookingRequest" b WHERE b.id = n."entityId"
              AND b.status::text IN ('EXPIRED', 'REJECTED', 'CANCELLED', 'COMPLETED')
          )
        )
      ORDER BY n."createdAt", n.id
      LIMIT ${BATCH_SIZE}
      FOR UPDATE OF n SKIP LOCKED
    )
    UPDATE "Notification" n
    SET "archivedAt" = ${now}, "updatedAt" = ${now}
    FROM eligible WHERE n.id = eligible.id
  `;
  return { archivedCount };
}
