import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/server";
import { getMyBusiness } from "@/server/business/getMyBusiness";
import { listCabinetBusinesses } from "@/server/permissions/business-permissions";
import { getEffectiveVerificationStatus } from "@/server/services/businessStatusMap";
import { getBusinessAdvertisingBalance } from "@/server/services/billing/billingBusiness.service";
import { BusinessShell } from "@/components/business/layout/BusinessShell";
import { Toaster } from "@/components/ui/toaster";
import { headers } from "next/headers";
import { buildRequireAuthLoginDestination } from "@/lib/auth/requireAuthRedirect";
import { buildSurfaceRedirectDestination } from "@/lib/routing/surface";
import { BackofficeProviders } from "@/components/providers/BackofficeProviders";
import { getBuildInfo } from "@/lib/system/buildInfo";
import { getCurrentAppVersion } from "@/lib/system/getCurrentAppVersion";
export default async function ProtectedBusinessLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const headerStore = await headers();
  const host = headerStore.get("x-forwarded-host") ?? headerStore.get("host");
  const protocol = headerStore.get("x-forwarded-proto");
  // 1. Check authentication
  const user = await getCurrentUser();
  if (!user) {
    redirect(await buildRequireAuthLoginDestination());
  }

  // 2. Partner cabinet: active BusinessMember (OWNER/MANAGER), else owned row; see getPartnerCabinetBusiness.
  // NOTE: ADMIN/MODERATOR users CAN have business access via BusinessMember - don't block by role.
  const business = await getMyBusiness(user.id);

  if (!business) {
    if (user.role === "USER") {
      redirect(
        buildSurfaceRedirectDestination({
          targetSurface: "public",
          targetPath: "/me",
          currentHost: host,
          currentProtocol: protocol,
        }),
      );
    }
    redirect(
      buildSurfaceRedirectDestination({
        targetSurface: "business",
        targetPath: "/onboarding",
        currentHost: host,
        currentProtocol: protocol,
      }),
    );
  }

  // 3. Check business verification status - redirect to pending if not approved
  const verificationStatus = getEffectiveVerificationStatus(business);
  if (verificationStatus !== "APPROVED") {
    redirect(
      buildSurfaceRedirectDestination({
        targetSurface: "business",
        targetPath: "/verification",
        currentHost: host,
        currentProtocol: protocol,
      }),
    );
  }

  // 4. Мягкое отключение / архив (публичный контент скрыт; кабинет недоступен до ACTIVE)
  if (business.operationalStatus !== "ACTIVE") {
    redirect(
      buildSurfaceRedirectDestination({
        targetSurface: "business",
        targetPath: "/suspended",
        currentHost: host,
        currentProtocol: protocol,
      }),
    );
  }

  const canBill = business.ownerUserId === user.id && business.verificationStatus === "APPROVED";
  const [businessBalanceBYN, currentReleaseVersion, companies] = await Promise.all([
    canBill ? getBusinessAdvertisingBalance(business.id) : null,
    getCurrentAppVersion(),
    listCabinetBusinesses(user.id),
  ]);
  const buildInfo = { ...getBuildInfo(), currentReleaseVersion };

  return (
    <BackofficeProviders>
      <BusinessShell
        canBill={canBill}
        buildInfo={buildInfo}
        companies={companies.length > 1 ? { currentId: business.id, items: companies } : undefined}
        user={{
          id: user.id,
          email: user.email,
          role: user.role,
          hasApprovedBusinessProfile: true,
          businessName: business.name,
          businessBalanceBYN: canBill ? businessBalanceBYN ?? 0 : undefined,
        }}
      >
        {children}
        <Toaster />
      </BusinessShell>
    </BackofficeProviders>
  );
}
