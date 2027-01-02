import { isReviewTargetType } from "@/lib/feedback/reviewTarget";
import { reviewAuthors } from "@/server/services/feedback/reviewAuthors";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/server";
import prisma from "@/lib/prisma";
import { moderatedPublicReviewWhere } from "@/lib/admin/getReviewsPendingCount";
import { FeedbackReviewStatus } from "@prisma/client";

const PAGE_SIZE = 30;

/** Only explicitly submitted public reviews enter moderation. */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user || (user.role !== "ADMIN" && user.role !== "MODERATOR")) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }

  const status = request.nextUrl.searchParams.get("status") ?? "PENDING";
  if (!Object.values(FeedbackReviewStatus).includes(status as FeedbackReviewStatus)) {
    return NextResponse.json({ error: "INVALID_STATUS" }, { status: 400 });
  }
  const targetType = request.nextUrl.searchParams.get("targetType") ?? "EVENT";
  if (!isReviewTargetType(targetType)) return NextResponse.json({ error: "INVALID_TARGET" }, { status: 400 });
  const page = Number(request.nextUrl.searchParams.get("page") ?? "1");
  if (!Number.isSafeInteger(page) || page < 1 || page > 10000) {
    return NextResponse.json({ error: "INVALID_PAGE" }, { status: 400 });
  }
  try {
    const where = {
      ...moderatedPublicReviewWhere,
      status: status as FeedbackReviewStatus,
      publicTargetType: targetType,
    };
    const [reviews, total, separatePendingCount] = await Promise.all([
      prisma.feedbackReview.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: PAGE_SIZE,
        skip: (page - 1) * PAGE_SIZE,
        select: {
          id: true, text: true, status: true, createdAt: true, updatedAt: true, moderatedAt: true, phoneVerifiedAt: true, rating: true, rejectionReason: true,
          reaction: { select: { targetId: true, value: true, visitStatus: true, userId: true } },
        },
      }),
      prisma.feedbackReview.count({ where }),
      status === "PENDING" ? Promise.resolve(null) : prisma.feedbackReview.count({ where: { ...where, status: "PENDING" } }),
    ]);
    const ids = [...new Set(reviews.map((review) => review.reaction.targetId))];
    const query = { where: { id: { in: ids } }, select: { id: true, title: true } } as const;
    const events = targetType === "EVENT" ? await prisma.activity.findMany(query) : targetType === "PLACE" ? await prisma.place.findMany(query) : await prisma.offer.findMany(query);
    const titles = new Map(events.map((event) => [event.id, event.title]));
    const authors = await reviewAuthors(reviews.map((review) => review.reaction.userId));
    return NextResponse.json({
      reviews: reviews.map((review) => ({
        id: review.id,
        text: review.text,
        status: review.status,
        createdAt: review.createdAt,
        version: review.updatedAt.toISOString(),
        displayDate: (review.moderatedAt ?? review.createdAt).toISOString(),
        phoneVerified: Boolean(review.phoneVerifiedAt),
        eventTitle: titles.get(review.reaction.targetId) ?? "Публикация недоступна",
        rating: review.rating,
        rejectionReason: review.rejectionReason,
        visitStatus: review.reaction.visitStatus,
        author: (review.reaction.userId && authors.get(review.reaction.userId)) || null,
      })),
      page, pageSize: PAGE_SIZE, total, pendingCount: separatePendingCount ?? total,
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("[event-review-moderation] list failed", error);
    return NextResponse.json({ error: "INTERNAL_ERROR" }, { status: 500 });
  }
}
