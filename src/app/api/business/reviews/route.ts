import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/server";
import { getMyBusiness } from "@/server/business/getMyBusiness";
import { loadBusinessPlaceReviews } from "@/server/services/feedback/businessPlaceReviews.service";

/**
 * GET /api/business/reviews
 * Get reviews for business's places
 */
export async function GET(request: NextRequest) {
  try {
    const user = await getCurrentUser();

    if (!user) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    // Get business profile
    const business = await getMyBusiness(user.id);

    if (!business) {
      return NextResponse.json(
        { success: false, error: "Business profile not found" },
        { status: 404 }
      );
    }

    const { searchParams } = new URL(request.url);
    const source = searchParams.get("source");
    const hasReply = searchParams.get("hasReply");
    const status = searchParams.get("status");

    const data = await loadBusinessPlaceReviews(business.id, { source, hasReply, status });
    return NextResponse.json({ success: true, data }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("GET /api/business/reviews error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}
