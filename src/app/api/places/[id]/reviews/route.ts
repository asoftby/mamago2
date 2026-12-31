import { checkRateLimit } from "@/lib/security/rateLimit";
import { NextRequest, NextResponse } from "next/server";
import { getPublicPublishedPlaceWhere } from "@/server/public/publicContentVisibility";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth/server";
import { Prisma } from "@prisma/client";
import { publicReviewInput } from "@/lib/feedback/publicReview";
import { publicReadRateLimit } from "@/lib/security/publicReadRateLimit";
import { getTrustedClientIp } from "@/lib/security/clientIp";
import { publicPersonName } from "@/lib/feedback/publicPersonName";
import { loadPublicReviews } from "@/server/services/feedback/publicEventReviews.service";
import { submitPublicReview, LegacyPlaceReviewExists } from "@/server/services/feedback/publicReview.service";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  if (!user.phoneE164 || !user.phoneVerifiedAt) return NextResponse.json({ error: "PHONE_NOT_VERIFIED" }, { status: 403 });
  const parsed = publicReviewInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "INVALID_REVIEW" }, { status: 400 });
  const { id } = await context.params;
  try {
    const limit = await checkRateLimit(`public-review:${user.id}`, 20, 60_000);
    if (!limit.allowed) return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429 });
    const phoneVerifiedAt = user.phoneVerifiedAt;
    const review = await prisma.$transaction(async tx => {
      const place = await tx.place.findFirst({ where: { id, ...getPublicPublishedPlaceWhere() }, select: { id: true } });
      if (!place) return null;
      return submitPublicReview(tx, { user: { ...user, phoneVerifiedAt }, target: { type: "PLACE", id }, ...parsed.data });
    });
    if (!review) return NextResponse.json({ error: "PLACE_NOT_FOUND" }, { status: 404 });
    if (review.conflict) return NextResponse.json({ error: "REVIEW_CONFLICT", status: review.status }, { status: 409 });
    return NextResponse.json({ success: true, data: { reviewId: review.id, status: review.status } });
  } catch (error) {
    if (error instanceof LegacyPlaceReviewExists) return NextResponse.json({ error: "REVIEW_EXISTS" }, { status: 409 });
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return NextResponse.json({ error: "RETRY" }, { status: 409 });
    console.error("[place-review] submission failed", error);
    return NextResponse.json({ error: "INTERNAL_ERROR" }, { status: 500 });
  }
}

/** Свежие отзывы mamaGo с текстом — для окна праздника. Полный список живёт на странице места. */
export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const limit = await checkRateLimit(...publicReadRateLimit("place_reviews", getTrustedClientIp(request)));
  if (!limit.allowed) return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429 });
  const { id } = await context.params;
  const place = await prisma.place.findFirst({ where: { id, ...getPublicPublishedPlaceWhere() }, select: { id: true } });
  if (!place) return NextResponse.json({ error: "PLACE_NOT_FOUND" }, { status: 404 });
  const [legacy, verified] = await Promise.all([
    prisma.placeReview.findMany({
      where: { placeId: id, status: "PUBLISHED", source: "MAMAGO", text: { not: null } },
      select: { id: true, authorName: true, rating: true, text: true, publishedAt: true, ownerReplyText: true },
      orderBy: { publishedAt: "desc" }, take: 20,
    }),
    loadPublicReviews("PLACE", id),
  ]);
  const reviews = [
    ...legacy.map((r) => ({ id: r.id, author: publicPersonName(r.authorName) ?? "Пользователь mamaGo", rating: r.rating, text: r.text, date: r.publishedAt.toISOString(), reply: r.ownerReplyText })),
    ...verified.reviews.map((r) => ({ id: r.id, author: "Пользователь mamaGo", rating: r.rating, text: r.text, date: r.date })),
  ].filter((r) => r.text?.trim()).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 20);
  return NextResponse.json({ reviews }, { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" } });
}
