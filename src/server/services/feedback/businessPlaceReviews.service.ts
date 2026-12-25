import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { publicPersonName } from "@/lib/feedback/publicPersonName";
import { DEFAULT_CITY_SLUG } from "@/lib/city/resolveCityContext";
import { getOfferPublicPath } from "@/lib/offers/offerPublicUrl";
import { getAbsolutePlacePublicUrl } from "@/lib/placePublicUrl";

type InboxRow = {
  id: string; placeId: string | null; targetType: "PLACE" | "OFFER"; targetId: string; citySlug: string | null; title: string; slug: string | null;
  source: "MAMAGO" | "GOOGLE"; status: "PUBLISHED" | "HIDDEN";
  authorName: string; rating: number; text: string | null; createdAt: Date;
  ownerReplyText: string | null; ownerReplyAuthorName: string | null; ownerReplyCreatedAt: Date | null;
};

/** То же правило, что `offerOwnerBusinessId`: бизнес места, а без места бизнес самого предложения. */
const offerOwnedBy = (businessId: string) =>
  Prisma.sql`CASE WHEN o."placeId" IS NULL THEN o."ownerBusinessId" ELSE p."ownerBusinessId" END = ${businessId}`;

function inboxRows(businessId: string) {
  // Join against the current owner rather than enumerate every place or load private reactions.
  return Prisma.sql`
    SELECT r.id, p.id AS "placeId", 'PLACE' AS "targetType", p.id AS "targetId", NULL::text AS "citySlug", p.title, p.slug, r.source::text AS source,
      r.status::text AS status, r."authorName", r.rating, r.text, r."createdAt",
      r."ownerReplyText", r."ownerReplyAuthorName", r."ownerReplyCreatedAt"
    FROM "PlaceReview" r JOIN "Place" p ON p.id = r."placeId"
    WHERE p."ownerBusinessId" = ${businessId} AND r.status IN ('PUBLISHED', 'HIDDEN')
    UNION ALL
    SELECT r.id, p.id AS "placeId", 'PLACE', p.id, NULL::text, p.title, p.slug, 'MAMAGO', 'PUBLISHED',
      'Пользователь mamaGo', r.rating, r.text, r."createdAt",
      CASE WHEN r."businessReplyStatus" = 'PUBLISHED' THEN r."businessReply" END,
      NULL::text, NULL::timestamp
    FROM "FeedbackReview" r JOIN "Place" p ON p.id = r."publicTargetId"
    WHERE p."ownerBusinessId" = ${businessId} AND r."publicTargetType" = 'PLACE'
      AND r.status = 'PUBLISHED' AND r."publicationConsentAt" IS NOT NULL
      AND r."phoneVerifiedAt" IS NOT NULL AND r.rating BETWEEN 1 AND 5
    UNION ALL
    SELECT r.id, p.id AS "placeId", 'OFFER', o.id, c.slug, o.title, o.slug, 'MAMAGO', 'PUBLISHED',
      'Пользователь mamaGo', r.rating, r.text, r."createdAt",
      CASE WHEN r."businessReplyStatus" = 'PUBLISHED' THEN r."businessReply" END,
      NULL::text, NULL::timestamp
    FROM "FeedbackReview" r JOIN "Offer" o ON o.id = r."publicTargetId"
      LEFT JOIN "Place" p ON p.id = o."placeId" LEFT JOIN "City" c ON c.id = p."cityId"
    WHERE ${offerOwnedBy(businessId)} AND r."publicTargetType" = 'OFFER'
      AND r.status = 'PUBLISHED' AND r."publicationConsentAt" IS NOT NULL
      AND r."phoneVerifiedAt" IS NOT NULL AND r.rating BETWEEN 1 AND 5
  `;
}

export async function loadBusinessReviews(businessId: string, filters: {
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
    reviews: reviews.map(({ title, slug, citySlug: placeCity, ...review }) => {
      const citySlug = review.placeId ? placeCity : DEFAULT_CITY_SLUG;
      return {
      ...review,
      authorName: publicPersonName(review.authorName) ?? "Пользователь mamaGo",
      ownerReplyAuthorName: publicPersonName(review.ownerReplyAuthorName),
      target: {
        title,
        href: review.targetType === "PLACE"
          ? getAbsolutePlacePublicUrl({ id: review.targetId, slug })
          : slug && citySlug ? getOfferPublicPath({ slug }, citySlug) : null,
      },
      };
    }),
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
export async function setBusinessPublicReply(businessId: string, id: string, text: string | null) {
  const offerCount = await prisma.$executeRaw`
    UPDATE "FeedbackReview" r SET "businessReply" = ${text},
      "businessReplyStatus" = CASE WHEN ${text}::text IS NULL THEN NULL ELSE 'PUBLISHED'::"FeedbackReviewStatus" END,
      "updatedAt" = CURRENT_TIMESTAMP
    FROM "Offer" o LEFT JOIN "Place" p ON p.id = o."placeId"
    WHERE r.id = ${id} AND o.id = r."publicTargetId"
      AND ${offerOwnedBy(businessId)} AND r."publicTargetType" = 'OFFER'
      AND r.status = 'PUBLISHED' AND r."publicationConsentAt" IS NOT NULL
      AND r."phoneVerifiedAt" IS NOT NULL AND r.rating BETWEEN 1 AND 5
  `;
  if (offerCount === 1) return true;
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
