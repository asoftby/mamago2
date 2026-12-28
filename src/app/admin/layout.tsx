import { ProfileUserProvider } from "@/components/account/ProfileUserContext";
import type { Metadata } from "next";
import React from "react";
import { AdminBottomNav } from "@/components/admin/AdminBottomNav";
import { AdminHeader } from "@/components/admin/AdminHeader";
import { AdminSidebar } from "@/components/admin/AdminSidebar";
import { getCurrentUser } from "@/lib/auth/server";
import { getModerationNavCounts } from "@/lib/admin/getModerationNavCounts";
import { getB2bPendingVerificationCount } from "@/lib/admin/getB2bPendingVerificationCount";
import { getImportPendingReviewCount } from "@/lib/admin/getImportPendingReviewCount";
import { getReviewsPendingCount } from "@/lib/admin/getReviewsPendingCount";
import type { ModerationNavCounts } from "@/lib/admin/moderationSidebarConfig";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { buildRequireAuthLoginDestination } from "@/lib/auth/requireAuthRedirect";
import { buildSurfaceRedirectDestination } from "@/lib/routing/surface";
import prisma from "@/lib/prisma";
import { BackofficeProviders } from "@/components/providers/BackofficeProviders";
import { NotificationSurfaceBootstrap } from "@/features/notifications/NotificationSurfaceBootstrap";
import { getBuildInfo } from "@/lib/system/buildInfo";
import { getCurrentAppVersion } from "@/lib/system/getCurrentAppVersion";
import { PERMANENT_NOINDEX_ROBOTS } from "@/lib/seo/indexingPolicy";

export const metadata: Metadata = {
  robots: PERMANENT_NOINDEX_ROBOTS,
};

const EMPTY_MODERATION_COUNTS: ModerationNavCounts = {
  queueTotal: 0,
  places: 0,
  events: 0,
  offers: 0,
};

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const headerStore = await headers();
  const host = headerStore.get("x-forwarded-host") ?? headerStore.get("host");
  const protocol = headerStore.get("x-forwarded-proto");
  const user = await getCurrentUser();

  // Require authentication for admin
  if (!user) {
    redirect(
      await buildRequireAuthLoginDestination({
        extra: { from: "admin" },
      }),
    );
  }

  if (user.role !== "ADMIN" && user.role !== "MODERATOR") {
    redirect(
      buildSurfaceRedirectDestination({
        targetSurface: "public",
        targetPath: "/me",
        currentHost: host,
        currentProtocol: protocol,
      }),
    );
  }

  // Check if user has approved business profile
  let hasApprovedBusinessProfile = false;
  try {
    const business = await prisma.business.findUnique({
      where: { ownerUserId: user.id },
      select: { isVerified: true, operationalStatus: true },
    });
    hasApprovedBusinessProfile = !!(
      business &&
      business.isVerified &&
      business.operationalStatus === "ACTIVE"
    );
  } catch (e) {
    console.error("admin layout: business check failed:", e);
  }

  let moderationCounts: ModerationNavCounts = EMPTY_MODERATION_COUNTS;
  let b2bPendingVerificationCount = 0;
  let importPendingReviewCount = 0;
  let reviewsPendingCount = 0;
  let buildInfo = getBuildInfo();
  try {
    const [counts0, counts1, counts2, counts3, currentReleaseVersion] = await Promise.all([
      getModerationNavCounts(),
      getB2bPendingVerificationCount(),
      getImportPendingReviewCount(),
      getReviewsPendingCount(),
      getCurrentAppVersion(),
    ]);
    [moderationCounts, b2bPendingVerificationCount, importPendingReviewCount, reviewsPendingCount] =
      [counts0, counts1, counts2, counts3];
    buildInfo = { ...buildInfo, currentReleaseVersion };
  } catch (e) {
    console.error("admin layout: counts failed:", e);
  }

  return (
    <BackofficeProviders>
      <NotificationSurfaceBootstrap surface="admin" />
      <div data-admin-cabinet className="biz-cabinet min-h-screen bg-gray-50 font-sans antialiased max-lg:has-[[data-biz-bottom-bar]]:[--biz-bar:calc(65px+max(0.5rem,env(safe-area-inset-bottom)))]">
        {/* Global Header */}
        <AdminHeader
          userEmail={user.email || undefined}
          userDisplayName={user.displayName}
          hasApprovedBusinessProfile={hasApprovedBusinessProfile}
        />

        {/* Two-column layout: Sidebar + Content */}
        <div className="flex min-h-[calc(100vh-4rem)]">
          {/* Left Sidebar - Hidden on mobile */}
          <div className="hidden lg:block bg-white border-r border-gray-200">
            <AdminSidebar
              role={user.role}
              moderationCounts={moderationCounts}
              b2bPendingVerificationCount={b2bPendingVerificationCount}
              importPendingReviewCount={importPendingReviewCount}
              reviewsPendingCount={reviewsPendingCount}
              buildInfo={buildInfo}
            />
          </div>

          {/* Right Content Area — min-w-0 чтобы flex не раздувал ширину по таблице; скролл остаётся внутри страниц */}
          <main className="min-w-0 flex-1 w-full lg:w-auto">
            <div className="mx-auto w-full min-w-0 max-w-[1400px] pb-[var(--biz-bar,0px)]">
              <ProfileUserProvider
                user={{ id: user.id, email: user.email ?? "", role: user.role, displayName: user.displayName, hasApprovedBusinessProfile }}
              >
                {children}
              </ProfileUserProvider>
            </div>
          </main>
        </div>

        <AdminBottomNav
          role={user.role}
          moderationCounts={moderationCounts}
          b2bPendingVerificationCount={b2bPendingVerificationCount}
          importPendingReviewCount={importPendingReviewCount}
          reviewsPendingCount={reviewsPendingCount}
        />
      </div>
    </BackofficeProviders>
  );
}
