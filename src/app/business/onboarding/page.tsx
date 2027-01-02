import { getCurrentUser } from "@/lib/auth/server";
import { redirect } from "next/navigation";
import { getMyBusiness, getOwnedBusinessProfile } from "@/server/business/getMyBusiness";
import { OnboardingForm } from "./OnboardingForm";
import { parseClaimPlaceId } from "./claimPlaceId";
import { BIZ } from "@/components/business/onboardingStyles";
import { getEffectiveVerificationStatus } from "@/server/services/businessStatusMap";
import { buildSurfaceRedirectDestination } from "@/lib/routing/surface";
import { getCurrentRequestRoutingContext } from "@/lib/routing/requestContext";
import { findApplicantBusiness } from "@/server/services/placeClaim.service";
import { loadBusinessContactOtpClientState } from "@/lib/phone-verification/businessContactVerification";

// Ensure Node.js runtime for fetch compatibility
export const runtime = "nodejs";

export default async function OnboardingPage({ searchParams }: { searchParams: Promise<{ claim?: string | string[] }> }) {
  const claimPlaceId = parseClaimPlaceId((await searchParams).claim);
  const routing = await getCurrentRequestRoutingContext();
  // 1. Auth guard
  const user = await getCurrentUser();
  
  if (!user) {
    redirect("/login");
  }

  // 2. Check existing business profile
  const existingBusiness = await getOwnedBusinessProfile(user.id);
  
  // Normalize Business entity to OnboardingForm initialData shape
  const normalizedInitialData = existingBusiness
    ? {
        subjectType: existingBusiness.subjectType,
        registrationFullName: existingBusiness.registrationFullName,
        unp: existingBusiness.unp ?? undefined,
        legalName: existingBusiness.legalName ?? undefined,
        phone: existingBusiness.phone ?? null,
        contactPhoneVerifiedAt: existingBusiness.contactPhoneVerifiedAt
          ? existingBusiness.contactPhoneVerifiedAt.toISOString()
          : null,
      }
    : null;
  
  if (existingBusiness) {
    const verificationStatus = getEffectiveVerificationStatus(existingBusiness);
    
    // «Это моё место»: the company is known already, go on with the claim
    if (claimPlaceId && (await getMyBusiness(user.id) ?? await findApplicantBusiness(user.id))) {
      redirect(buildSurfaceRedirectDestination({ targetSurface: "business", targetPath: `/claim/${claimPlaceId}`, ...routing }));
    }

    // APPROVED → dashboard
    if (verificationStatus === "APPROVED") {
      redirect(
        buildSurfaceRedirectDestination({
          targetSurface: "business",
          targetPath: "/dashboard",
          ...routing,
        }),
      );
    }
    
    // PENDING → verification page
    if (verificationStatus === "PENDING") {
      redirect(
        buildSurfaceRedirectDestination({
          targetSurface: "business",
          targetPath: "/verification",
          ...routing,
        }),
      );
    }
    
    // DRAFT or REJECTED → stay here to edit
  }

  // 3. Render onboarding form
  const isEditing = !!existingBusiness;
  const verificationStatus = existingBusiness 
    ? getEffectiveVerificationStatus(existingBusiness)
    : null;

  const initialBusinessContactOtpState =
    await loadBusinessContactOtpClientState(user.id);

  return (
    <div className="mx-auto w-full max-w-[560px]">
        <p className="mb-6 text-sm font-semibold text-[#004A70]">mamaGo Business</p>
        <h1 className={BIZ.title}>{isEditing ? "Данные вашей компании" : "Расскажите о вашем бизнесе"}</h1>
        <p className={`${BIZ.lead} mb-6`}>После проверки сможете публиковать места, события и предложения и видеть их результаты.</p>

        <div className="space-y-5">
          {isEditing && verificationStatus === "REJECTED" && (
            <div className={`${BIZ.card} ${BIZ.tone.danger}`}>
              <h2 className="m-0 text-sm font-semibold">Заявка отклонена</h2>
              <p className="mt-1">Исправьте данные ниже и отправьте заявку повторно.</p>
              {existingBusiness?.reviewNote && <p className="mt-2 whitespace-pre-wrap">{existingBusiness.reviewNote}</p>}
            </div>
          )}

          {isEditing && verificationStatus === "NEEDS_INFO" && (
            <div className={`${BIZ.card} ${BIZ.tone.warning}`}>
              <p className="font-semibold">Нужно уточнить данные</p>
              <p className="mt-1">Внесите исправления, которые запросил модератор, и отправьте форму повторно.</p>
              {existingBusiness?.reviewNote && <p className="mt-2 whitespace-pre-wrap">{existingBusiness.reviewNote}</p>}
            </div>
          )}

          <OnboardingForm
            currentUserId={user.id}
            claimPlaceId={claimPlaceId}
            initialData={normalizedInitialData}
            accountPhoneE164={user.phoneE164 ?? null}
            accountPhoneVerifiedAt={user.phoneVerifiedAt?.toISOString() ?? null}
            businessContactVerifiedPhoneE164={user.businessContactVerifiedPhoneE164 ?? null}
            businessContactPhoneVerifiedAt={user.businessContactPhoneVerifiedAt?.toISOString() ?? null}
            initialBusinessContactOtpState={initialBusinessContactOtpState}
          />
        </div>
    </div>
  );
}
