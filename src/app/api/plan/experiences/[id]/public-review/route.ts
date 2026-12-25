import { checkRateLimit } from "@/lib/security/rateLimit";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/server";
import { prisma } from "@/lib/prisma";
import { publicReviewInput } from "@/lib/feedback/publicReview";
import { planReviewTarget, REVIEW_TARGET_TYPES } from "@/lib/feedback/reviewTarget";
import { submitPublicReview, LegacyPlaceReviewExists, visibleReviewPlan } from "@/server/services/feedback/publicReview.service";
import { canReviewOffer } from "@/server/services/feedback/offerReviewAccess";
import { Prisma } from "@prisma/client";

// A separate write: neither a private emoji nor a legacy comment implies public consent.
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
    const result = await prisma.$transaction(async tx => {
      const visit = await tx.experience.findFirst({ where: { id, userId: user.id, attendance: "ATTENDED", entityType: { in: [...REVIEW_TARGET_TYPES] } } });
      if (!visit || !visit.feedbackSentiment) return null;
      const plan = await visibleReviewPlan(tx, user.id, visit.sourcePlanItemId);
      const target = plan && planReviewTarget(plan);
      if (!plan || !target || target.type !== visit.entityType || target.id !== visit.entityId) return null;
      if (target.type === "OFFER" && !await canReviewOffer(tx, user.id, target.id)) return "NOT_CONFIRMED" as const;
      return submitPublicReview(tx, { user: { ...user, phoneVerifiedAt }, target, rating: parsed.data.rating, text: parsed.data.text, visit: { sentiment: visit.feedbackSentiment, familyId: plan.familyId } });
    });
    if (!result) return NextResponse.json({ error: "VISIT_NOT_FOUND" }, { status: 404 });
    if (result === "NOT_CONFIRMED") return NextResponse.json({ error: "BOOKING_NOT_CONFIRMED" }, { status: 403 });
    if (result.conflict) return NextResponse.json({ error: "REVIEW_CONFLICT", status: result.status }, { status: 409 });
    return NextResponse.json({ status: result.status, rating: result.rating });
  } catch (error) {
    if (error instanceof LegacyPlaceReviewExists) return NextResponse.json({ error: "REVIEW_EXISTS" }, { status: 409 });
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return NextResponse.json({ error: "RETRY" }, { status: 409 });
    console.error("[public-review] submission failed", error);
    return NextResponse.json({ error: "INTERNAL_ERROR" }, { status: 500 });
  }
}
