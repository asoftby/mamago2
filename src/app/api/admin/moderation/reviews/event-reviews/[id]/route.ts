import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/server";
import { publicReviewModerationInput } from "@/lib/feedback/publicReview";
import { moderatePublicReview } from "@/server/services/feedback/moderatePublicReview.service";

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user || (user.role !== "ADMIN" && user.role !== "MODERATOR")) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const parsed = publicReviewModerationInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "INVALID_ACTION" }, { status: 400 });
  const { id } = await context.params;
  const published = parsed.data.action === "publish";
  try {
    const changed = await moderatePublicReview(id, { ...parsed.data, moderatorId: user.id });
    return changed ? NextResponse.json({ status: published ? "PUBLISHED" : "REJECTED" }) : NextResponse.json({ error: "NOT_PENDING" }, { status: 409 });
  } catch (error) {
    console.error("[review-moderation] failed", error);
    return NextResponse.json({ error: "INTERNAL_ERROR" }, { status: 500 });
  }
}
