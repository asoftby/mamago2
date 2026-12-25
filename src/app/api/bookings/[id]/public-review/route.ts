import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { checkRateLimit } from "@/lib/security/rateLimit";
import { getCurrentUser } from "@/lib/auth/server";
import { prisma } from "@/lib/prisma";
import { publicReviewInput } from "@/lib/feedback/publicReview";
import { submitPublicReview } from "@/server/services/feedback/publicReview.service";
import { reviewableOfferBookingWhere } from "@/server/services/feedback/offerReviewAccess";

/** Публичный отзыв о предложении по подтверждённой заявке. Один на родителя и предложение. */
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
    const result = await prisma.$transaction(async (tx) => {
      const booking = await tx.bookingRequest.findFirst({
        where: { AND: [reviewableOfferBookingWhere(user.id), { id }] }, select: { offerId: true, status: true },
      });
      if (!booking?.offerId) return null;
      return submitPublicReview(tx, {
        user: { ...user, phoneVerifiedAt }, target: { type: "OFFER", id: booking.offerId },
        rating: parsed.data.rating, text: parsed.data.text, visitCompleted: booking.status === "COMPLETED",
      });
    });
    if (!result) return NextResponse.json({ error: "BOOKING_NOT_CONFIRMED" }, { status: 403 });
    if (result.conflict) return NextResponse.json({ error: "REVIEW_CONFLICT", status: result.status }, { status: 409 });
    return NextResponse.json({ status: result.status, rating: result.rating });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return NextResponse.json({ error: "RETRY" }, { status: 409 });
    console.error("[public-review] booking submission failed", error);
    return NextResponse.json({ error: "INTERNAL_ERROR" }, { status: 500 });
  }
}
