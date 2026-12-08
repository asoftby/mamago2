/**
 * GET /api/business/analytics/publications/[entityType]/[entityId]
 *
 * Per-publication drill-down for a business's own publication — Task 3
 * Business Analytics MVP. Reuses the exact same
 * getPublicationAnalyticsDetail() aggregate (and its CTA target-action
 * labels) already built for Admin — no second implementation of rate/CTA
 * grouping.
 *
 * P0: entityId is client-supplied and MUST NOT be trusted. Every request
 * re-verifies server-side that the requested entity actually belongs to the
 * authenticated user's own business (businessOwnsPublication) before any
 * analytics query runs. A foreign or nonexistent publication returns 404
 * with zero metric leakage — never a 200 with empty/zeroed data (which
 * would itself confirm/deny existence of a foreign entity).
 */
import { NextRequest, NextResponse } from "next/server";
import { AnalyticsEntityType } from "@prisma/client";
import { getBusinessPublicationBookingCounts } from "@/server/services/business/businessPublicationBookings";
import { emptyPublicationBookingCounts } from "@/lib/business/publicationBookingCounts";
import { resolveBusinessStatsRange } from "@/lib/business/publicationAnalyticsRange";
import { getPublicationPromotionPeriods, parsePromotionHistoryCursor } from "@/server/services/promotion/boostPerformance.service";
import { getBusinessPublicationDailyMetrics } from "@/server/services/business/businessPublicationDailyMetrics";
import { getCurrentUser } from "@/lib/auth/server";
import { getMyBusiness } from "@/server/business/getMyBusiness";
import { businessOwnsPublication } from "@/server/services/business/businessAnalyticsAccess";
import { getPublicationAnalyticsDetail } from "@/server/services/analytics/analyticsContentPerformance.service";

// Business Analytics MVP only covers publication types a business can own.
const BUSINESS_ENTITY_TYPES = new Set(["EVENT", "OFFER", "PLACE"]);

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ entityType: string; entityId: string }> },
) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const business = await getMyBusiness(user.id);
    if (!business) {
      return NextResponse.json({ error: "Business not found" }, { status: 404 });
    }

    const { entityType: rawEntityType, entityId } = await params;
    const entityType = rawEntityType.toUpperCase();
    if (!BUSINESS_ENTITY_TYPES.has(entityType) || !entityId) {
      return NextResponse.json({ error: "invalid_entity" }, { status: 400 });
    }

    const owns = await businessOwnsPublication({
      userId: user.id,
      businessId: business.id,
      entityType: entityType as AnalyticsEntityType,
      entityId,
    });
    if (!owns) {
      // Foreign or nonexistent publication — 404, no metric leakage.
      return NextResponse.json({ error: "Publication not found" }, { status: 404 });
    }

    // History is independent of the selected statistics period and fetched only on demand.
    if (request.nextUrl.searchParams.get("section") === "boost") {
      if (entityType !== "EVENT" && entityType !== "OFFER") {
        return NextResponse.json({ error: "invalid_entity" }, { status: 400 });
      }
      const rawCursor = request.nextUrl.searchParams.get("cursor");
      const cursor = rawCursor === null ? undefined : parsePromotionHistoryCursor(rawCursor);
      if (cursor === null) return NextResponse.json({ error: "Некорректная страница" }, { status: 400 });
      const history = await getPublicationPromotionPeriods({ entityType, entityId, businessId: business.id, cursor });
      return NextResponse.json(history, { headers: { "Cache-Control": "private, no-store" } });
    }

    const range = resolveBusinessStatsRange(request.nextUrl.searchParams);
    if (!range) {
      return NextResponse.json({ error: "Проверьте даты (не более 366 дней)" }, { status: 400 });
    }

    const [data, daily, bookings] = await Promise.all([
      getPublicationAnalyticsDetail({
        entityType: entityType as AnalyticsEntityType,
        entityId,
        filters: { dateRange: "7d", city: "" },
        rangeOverride: range,
      }),
      getBusinessPublicationDailyMetrics(entityType as AnalyticsEntityType, entityId, range),
      getBusinessPublicationBookingCounts({
        businessId: business.id,
        publications: [{ entityType: entityType as "EVENT" | "OFFER" | "PLACE", entityId }],
        range,
      }),
    ]);
    return NextResponse.json({
      ...data,
      daily,
      bookings: bookings.get(`${entityType}:${entityId}`) ?? emptyPublicationBookingCounts(),
    });
  } catch (err) {
    console.error(
      "[GET /api/business/analytics/publications/[entityType]/[entityId]]",
      err,
    );
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
