import { billingOwner, currentPlan } from "@/server/services/billing/cabinet";
import { getCurrentUser } from "@/lib/auth/server";
import { redirect } from "next/navigation";
import { getBusinessPayer } from "@/server/business/payerProfile";
import { invoicePayer } from "@/lib/billing/payer";
import { getMyBusiness } from "@/server/business/getMyBusiness";
import { buildSurfaceRedirectDestination } from "@/lib/routing/surface";
import { getCurrentRequestRoutingContext } from "@/lib/routing/requestContext";
import { getBusinessWorkspaceData } from "@/server/services/business/businessWorkspace.service";
import { DashboardClient } from "@/components/business/dashboard/DashboardClient";
import type { DashboardData } from "@/components/business/dashboard/DashboardClient";
import { loadBusinessPlaceReviews } from "@/server/services/feedback/businessPlaceReviews.service";
import { getDashboardBookings } from "@/server/services/business/businessDashboardBookings";
import { getDashboardPublications } from "@/server/services/business/businessDashboardPublications";

export default async function BusinessDashboardPage() {
  const routing = await getCurrentRequestRoutingContext();
  const user = await getCurrentUser();

  if (!user) {
    redirect(
      buildSurfaceRedirectDestination({
        targetSurface: "public",
        targetPath: "/login",
        ...routing,
      }),
    );
  }

  const business = await getMyBusiness(user.id);

  if (!business) {
    redirect(
      buildSurfaceRedirectDestination({
        targetSurface: "business",
        targetPath: "/onboarding",
        ...routing,
      }),
    );
  }

  const workspace = await getBusinessWorkspaceData({
    userId: user.id,
    businessId: business.id,
    period: "week",
  });

  const { reviews, stats } = await loadBusinessPlaceReviews(business.id, { status: "published", limit: 3 });
  const canBill = business.ownerUserId === user.id && (await billingOwner(user.id))?.id === business.id;
  const href = (path: string) =>
    buildSurfaceRedirectDestination({ targetSurface: "business", targetPath: path, ...routing });

  const dashboardData: DashboardData = {
    businessName: business.name,
    cardCount: workspace.places.length + workspace.events.length + workspace.offers.length,
    newBookingCount: workspace.newBookingCount,
    publications: await getDashboardPublications(workspace),
    bookings: await getDashboardBookings(business.id),
    reviews: {
      total: stats.total,
      averageRating: stats.averageRating,
      items: reviews.map((r) => ({ id: r.id, authorName: r.authorName, rating: r.rating, text: r.text, createdAt: r.createdAt, canReply: r.source === "MAMAGO" && !r.ownerReplyText, placeTitle: r.place.title })),
    },
    needsRequisites: canBill && !invoicePayer((await getBusinessPayer(user.id)).profile),
    billing: canBill
      ? { plan: await currentPlan(business.id), balance: workspace.billingSummary?.account.depositBalance?.toNumber() ?? 0 }
      : null,
    hrefs: {
      inquiries: href("/bookings"),
      publications: href("/publications"),
      reviews: href("/reviews"),
      billing: href("/billing"),
      plan: href("/billing/plan"),
    },
  };

  return <DashboardClient data={dashboardData} />;
}
