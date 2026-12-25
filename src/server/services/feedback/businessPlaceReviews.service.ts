import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

type InboxRow = {
  id: string; placeId: string; title: string; slug: string | null;
  source: "MAMAGO" | "GOOGLE"; status: "PUBLISHED" | "HIDDEN";
  authorName: string; rating: number; text: string | null; createdAt: Date;
  ownerReplyText: string | null; ownerReplyAuthorName: string | null; ownerReplyCreatedAt: Date | null;
};

function inboxRows(businessId: string) {
  // Join against the current owner rather than enumerate every place or load private reactions.
  return Prisma.sql`
    SELECT r.id, p.id AS "placeId", p.title, p.slug, r.source::text AS source,
      r.status::text AS status, r."authorName", r.rating, r.text, r."createdAt",
      r."ownerReplyText", r."ownerReplyAuthorName", r."ownerReplyCreatedAt"
    FROM "PlaceReview" r JOIN "Place" p ON p.id = r."placeId"
    WHERE p."ownerBusinessId" = ${businessId} AND r.status IN ('PUBLISHED', 'HIDDEN')
    UNION ALL
    SELECT r.id, p.id AS "placeId", p.title, p.slug, 'MAMAGO', 'PUBLISHED',
      'Пользователь mamaGo', r.rating, r.text, r."createdAt",
      CASE WHEN r."businessReplyStatus" = 'PUBLISHED' THEN r."businessReply" END,
      NULL::text, NULL::timestamp
    FROM "FeedbackReview" r JOIN "Place" p ON p.id = r."publicTargetId"
    WHERE p."ownerBusinessId" = ${businessId} AND r."publicTargetType" = 'PLACE'
      AND r.status = 'PUBLISHED' AND r."publicationConsentAt" IS NOT NULL
      AND r."phoneVerifiedAt" IS NOT NULL AND r.rating BETWEEN 1 AND 5
  `;
}

export async function loadBusinessPlaceReviews(businessId: string, filters: {
  source?: string | null; hasReply?: string | null; status?: string | null; limit?: number;
} = {}) {
  const { source, hasReply, status, limit = 100 } = filters;
  const rows = inboxRows(businessId);
  const [reviews, statsRows] = await Promise.all([
    prisma.$queryRaw<InboxRow[]>`
      SELECT * FROM (${rows}) inbox WHERE TRUE
      ${source && source !== "all" ? Prisma.sql`AND source = ${source.toUpperCase()}` : Prisma.empty}
      ${status && status !== "all" ? Prisma.sql`AND status = ${status.toUpperCase()}` : Prisma.empty}
      ${hasReply === "true" ? Prisma.sql`AND "ownerReplyText" IS NOT NULL` : hasReply === "false" ? Prisma.sql`AND "ownerReplyText" IS NULL` : Prisma.empty}
      ORDER BY "createdAt" DESC, id DESC LIMIT ${limit}
    `,
    prisma.$queryRaw<{ total: number; withoutReply: number; averageRating: number }[]>`
      SELECT COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE "ownerReplyText" IS NULL)::int AS "withoutReply",
        COALESCE(AVG(rating), 0)::float8 AS "averageRating"
      FROM (${rows}) inbox WHERE status = 'PUBLISHED'
    `,
  ]);
  return {
    reviews: reviews.map(({ title, slug, ...review }) => ({ ...review, place: { id: review.placeId, title, slug } })),
    stats: statsRows[0] ?? { total: 0, withoutReply: 0, averageRating: 0 },
  };
}

/** Только отзывы, на которые можно ответить в кабинете. */
export async function countUnansweredPlaceReviews(businessId: string): Promise<number> {
  const [row] = await prisma.$queryRaw<{ count: number }[]>`
    SELECT COUNT(*)::int AS count FROM (${inboxRows(businessId)}) inbox
    WHERE status = 'PUBLISHED' AND source = 'MAMAGO' AND "ownerReplyText" IS NULL
  `;
  return row?.count ?? 0;
}

/** The owner/status/consent checks are part of the write, not a stale preflight. */
export async function setBusinessPublicPlaceReply(businessId: string, id: string, text: string | null) {
  const count = await prisma.$executeRaw`
    UPDATE "FeedbackReview" r SET "businessReply" = ${text},
      "businessReplyStatus" = CASE WHEN ${text}::text IS NULL THEN NULL ELSE 'PUBLISHED'::"FeedbackReviewStatus" END,
      "updatedAt" = CURRENT_TIMESTAMP
    FROM "Place" p WHERE r.id = ${id} AND p.id = r."publicTargetId"
      AND p."ownerBusinessId" = ${businessId} AND r."publicTargetType" = 'PLACE'
      AND r.status = 'PUBLISHED' AND r."publicationConsentAt" IS NOT NULL
      AND r."phoneVerifiedAt" IS NOT NULL AND r.rating BETWEEN 1 AND 5
  `;
  return count === 1;
}
