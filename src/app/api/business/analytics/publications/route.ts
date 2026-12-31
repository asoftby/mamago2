/**
 * GET /api/business/analytics/publications
 *
 * Full list of the current business's own publications (Event/Offer/Place)
 * with real aggregate UserEvent metrics — Task 3 Business Analytics MVP.
 * Server-side scoped to the caller's own business (getMyBusiness), same
 * pattern as /api/business/bookings/analytics. No entityId is ever accepted
 * from the client here — the list is entirely derived from ownership.
 */
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/server";
import { getMyBusiness } from "@/server/business/getMyBusiness";
import { getBusinessPublicationsPerformance } from "@/server/services/business/businessWorkspace.service";
import { getBusinessCtaBreakdown } from "@/server/services/business/businessPublicationDailyMetrics";
import { getBusinessPublicationBookingCounts } from "@/server/services/business/businessPublicationBookings";
import { emptyPublicationBookingCounts } from "@/lib/business/publicationBookingCounts";
import { resolveBusinessStatsRange } from "@/lib/business/publicationAnalyticsRange";

export async function GET(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const business = await getMyBusiness(user.id);
    if (!business) {
      return NextResponse.json({ error: "Business not found" }, { status: 404 });
    }

    const range = resolveBusinessStatsRange(request.nextUrl.searchParams);
    if (!range) {
      return NextResponse.json({ error: "Проверьте даты (не более 366 дней)" }, { status: 400 });
    }
    const { start, end } = range;

    const publications = await getBusinessPublicationsPerformance({
      userId: user.id,
      businessId: business.id,
      dateRange: { start, end },
    });
    const bookings = await getBusinessPublicationBookingCounts({ businessId: business.id, publications, range });
    const ctaBreakdown = await getBusinessCtaBreakdown(publications, range);
    return NextResponse.json({
      publications: publications.map(row => ({
        ...row,
        bookings: bookings.get(`${row.entityType}:${row.entityId}`) ?? emptyPublicationBookingCounts(),
      })),
      ctaBreakdown,
      range: { start: start.toISOString(), end: end.toISOString() },
    });
  } catch (err) {
    console.error("[GET /api/business/analytics/publications]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
