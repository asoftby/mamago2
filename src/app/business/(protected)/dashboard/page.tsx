import { billingOwner, currentPlan } from "@/server/services/billing/cabinet";
import { getCurrentUser } from "@/lib/auth/server";
import prisma from "@/lib/prisma";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getBusinessPayer } from "@/server/business/payerProfile";
import { invoicePayer } from "@/lib/billing/payer";
import { getMyBusiness } from "@/server/business/getMyBusiness";
import { buildSurfaceRedirectDestination } from "@/lib/routing/surface";
import { getCurrentRequestRoutingContext } from "@/lib/routing/requestContext";
import { getBusinessWorkspaceData, getPeriodRange } from "@/server/services/business/businessWorkspace.service";
import { DashboardClient } from "@/components/business/dashboard/DashboardClient";
import type { DashboardData } from "@/components/business/dashboard/DashboardClient";
import { loadBusinessReviews } from "@/server/services/feedback/businessPlaceReviews.service";
import { getDashboardBookings } from "@/server/services/business/businessDashboardBookings";
import { VerificationBanner } from "@/components/business/VerificationBanner";
import { ReputationCard } from "@/components/business/dashboard/ReputationCard";
import { getBusinessReputation } from "@/server/services/business/businessReputation";
import { getBusinessContentAssistant } from "@/server/services/business/businessContentAssistant.service";
import { getFreeBoostDialogState } from "@/server/services/promotion/dailyFreeBoost.service";
import { buildBusinessOnboardingSnapshot } from "@/lib/business/onboardingProgress";
import { shouldAutoOpenBusinessTour } from "@/lib/business/shouldAutoOpenBusinessTour";
import { parseDashboardPeriod } from "@/lib/business/dashboardPeriod";
import { getDashboardPublications } from "@/server/services/business/businessDashboardPublications";

async function Reputation({ businessId, requestsHref }: { businessId: string; requestsHref: string }) {
  const [reputation, snapshot] = await Promise.all([getBusinessReputation(businessId), getBusinessContentAssistant(businessId)]);
  return <ReputationCard reputation={reputation} snapshot={snapshot} requestsHref={requestsHref} />;
}

export default async function BusinessDashboardPage({
  searchParams,
}: {
  searchParams?: Promise<{ period?: string; from?: string; to?: string }>;
}) {
  const selection = parseDashboardPeriod((await searchParams) ?? {});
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
    period: selection.period,
    dateRange: selection.dateRange,
  });
  const range = selection.dateRange ?? (({ from, to }) => ({ start: from, end: to }))(getPeriodRange(selection.period));
  const [freeBoost, learned, requests] = await Promise.all([
    getFreeBoostDialogState({ userId: user.id, businessId: business.id }),
    prisma.businessOnboardingState.findUnique({
      where: { businessId_userId: { businessId: business.id, userId: user.id } },
      select: { startedAt: true, tourCompletedAt: true, tourSkippedAt: true, firstPublicViewedAt: true },
    }),
    prisma.bookingRequest.count({ where: { businessId: business.id, createdAt: { gte: range.start, lte: range.end } } }),
  ]);
  const onboarding = buildBusinessOnboardingSnapshot(
    [
      ...workspace.places.map((item) => ({ ...item, kind: "place" as const })),
      ...workspace.events.map((item) => ({ ...item, kind: "event" as const })),
      ...workspace.offers.map((item) => ({ ...item, kind: "offer" as const })),
    ],
    learned && {
      startedAt: learned.startedAt?.toISOString() ?? null,
      tourCompletedAt: learned.tourCompletedAt?.toISOString() ?? null,
      tourSkippedAt: learned.tourSkippedAt?.toISOString() ?? null,
      firstPublicViewedAt: learned.firstPublicViewedAt?.toISOString() ?? null,
    },
  );

  const { reviews, stats } = await loadBusinessReviews(business.id, { status: "published", limit: 3 });
  const canBill = business.ownerUserId === user.id && (await billingOwner(user.id))?.id === business.id;
  const href = (path: string) =>
    buildSurfaceRedirectDestination({ targetSurface: "business", targetPath: path, ...routing });

  const dashboardData: DashboardData = {
    businessName: business.name,
    verified: business.verificationStatus === "APPROVED",
    tourAutoOpen: shouldAutoOpenBusinessTour(onboarding),
    results: {
      period: selection.dateRange ? "custom" : selection.period,
      customLabel: selection.dateRange ? selection.label : undefined,
      label: selection.label,
      requests,
      clicks: workspace.totalCtaClicks,
    },
    freeBoost: freeBoost.availableToday && freeBoost.candidates.some((item) => item.eligible && !item.activeBoostUntil),
    cardCount: workspace.places.length + workspace.events.length + workspace.offers.length,
    newBookingCount: workspace.newBookingCount,
    publications: await getDashboardPublications(workspace, selection),
    bookings: await getDashboardBookings(business.id),
    reviews: {
      total: stats.total,
      averageRating: stats.averageRating,
      items: reviews.map((r) => ({ id: r.id, authorName: r.authorName, rating: r.rating, text: r.text, createdAt: r.createdAt, canReply: r.source === "MAMAGO" && !r.ownerReplyText, placeTitle: r.target.title })),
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

  return (
    <DashboardClient
      data={dashboardData}
      verification={<VerificationBanner status={business.verificationStatus === "NEEDS_INFO" ? "DRAFT" : business.verificationStatus} reviewNote={business.reviewNote} />}
      reputation={<Suspense fallback={null}><Reputation businessId={business.id} requestsHref={dashboardData.hrefs.inquiries} /></Suspense>}
    />
  );
}
