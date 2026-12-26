import { getCurrentUser } from "@/lib/auth/server";
import { redirect } from "next/navigation";
import { getOwnedBusinessProfile } from "@/server/business/getMyBusiness";
import Link from "next/link";
import type { ReactNode } from "react";
import { ClockIcon } from "@/components/icons/solar";
import { BIZ } from "@/components/business/onboardingStyles";
import { Button } from "@/components/ui/button";
import { VerificationPendingNextSteps } from "@/components/business/verification/VerificationPendingNextSteps";
import { UnpVerificationNotice } from "@/components/business/verification/UnpVerificationNotice";
import { getEffectiveVerificationStatus } from "@/server/services/businessStatusMap";
import prisma from "@/lib/prisma";
import { buildSurfaceRedirectDestination } from "@/lib/routing/surface";
import { getCurrentRequestRoutingContext } from "@/lib/routing/requestContext";

/**
 * Business Verification Status Page - CANONICAL
 * Shows verification status for DRAFT, PENDING, and REJECTED businesses
 * APPROVED businesses are redirected to dashboard
 */
export default async function BusinessVerificationPage() {
  const routing = await getCurrentRequestRoutingContext();
  // Auth guard
  const user = await getCurrentUser();
  
  if (!user) {
    redirect("/login");
  }

  // Check business exists
  const business = await getOwnedBusinessProfile(user.id);
  
  if (!business) {
    redirect(
      buildSurfaceRedirectDestination({
        targetSurface: "business",
        targetPath: "/onboarding",
        ...routing,
      }),
    );
  }

  // Get effective verification status
  const verificationStatus = getEffectiveVerificationStatus(business);

  // DRAFT → redirect to onboarding
  if (verificationStatus === "DRAFT") {
    redirect(
      buildSurfaceRedirectDestination({
        targetSurface: "business",
        targetPath: "/onboarding",
        ...routing,
      }),
    );
  }

  // If approved, redirect to dashboard
  if (verificationStatus === "APPROVED") {
    redirect(
      buildSurfaceRedirectDestination({
        targetSurface: "business",
        targetPath: "/dashboard",
        ...routing,
      }),
    );
  }

  // Fetch verification logs for history
  const verificationLogs = await prisma.businessVerificationLog.findMany({
    where: { businessId: business.id },
    include: {
      reviewedBy: {
        select: {
          email: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 5,
  });

  const isPending = verificationStatus === "PENDING";
  const isNeedsInfo = verificationStatus === "NEEDS_INFO";
  const isRejected = verificationStatus === "REJECTED";

  // Get last moderator comment from logs or business.reviewNote
  const lastLog = verificationLogs[0];
  const moderatorComment = business.reviewNote || lastLog?.note;
  const lastReviewDate = business.reviewedAt || lastLog?.createdAt;

  const onboardingHref = buildSurfaceRedirectDestination({ targetSurface: "business", targetPath: "/onboarding", ...routing });
  const head = isPending
    ? { title: "Ваша заявка отправлена", lead: "Обычно 1–2 рабочих дня. Результат пришлём на email." }
    : isRejected
      ? { title: "Заявка отклонена", lead: "Проверьте данные и отправьте повторно." }
      : { title: "Нужно уточнить данные", lead: "Исправьте и отправьте форму ещё раз." };
  const rows = [
    ["Юридическое название / ФИО", business.registrationFullName || business.legalName],
    ["УНП", business.unp],
    ["Телефон", business.phone],
    ["Статус", isPending ? (
      <span className="flex items-center gap-2 text-[#6F675F]"><ClockIcon width={18} height={18} />На проверке</span>
    ) : isNeedsInfo ? "Требуется уточнение" : "Отклонено"],
  ].filter(([, value]) => Boolean(value)) as [string, ReactNode][];

  return (
    <div className="min-h-screen bg-white px-6 py-8 sm:py-12">
      <div className="mx-auto w-full max-w-[560px]">
        <p className="mb-6 text-[15px] font-semibold text-[#004A70]">mamaGo Business</p>
        <h1 className={BIZ.title}>{head.title}</h1>
        <p className={BIZ.lead}>{head.lead}</p>

        {!isPending && moderatorComment ? (
          <div className={`mt-5 ${BIZ.card} ${isRejected ? BIZ.tone.danger : BIZ.tone.warning}`}>
            <h2 className="m-0 text-[15px] font-semibold">{isRejected ? "Причина" : "Что пишет модератор"}</h2>
            <p className="mt-1 whitespace-pre-wrap">{moderatorComment}</p>
            {lastReviewDate && <p className="mt-2 text-[13px]">{new Date(lastReviewDate).toLocaleString("ru-RU")}</p>}
          </div>
        ) : null}

        {!isPending ? (
          <Button variant="business" asChild className={`mt-5 flex items-center justify-center ${BIZ.primary}`}>
            <Link href={onboardingHref}>{isRejected ? "Исправить и отправить снова" : "Исправить данные"}</Link>
          </Button>
        ) : null}

        <dl className="m-0 mt-6">
          {rows.map(([label, value]) => (
            <div key={label} className="border-b border-[#ECE6DD] py-3">
              <dt className="text-[14px] text-[#5C544B]">{label}</dt>
              <dd className="m-0 text-[16px] font-semibold text-[#141210]">{value}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-3 text-[14px] leading-[1.45] text-[#5C544B]">
          {business.subjectType === "SELF_EMPLOYED_NPD"
            ? <p>Регистрацию НПД проверяет администратор в сервисе МНС. Результат: {business.npdCheckStatus}. Допустимость деятельности проверяется отдельно.</p>
            : business.unp && <UnpVerificationNotice business={business} />}
        </div>

        {isPending && <VerificationPendingNextSteps />}

        {verificationLogs.length > 0 && (
          <>
            <h2 className="mb-1 mt-8 text-[19px] font-semibold text-[#141210]">История проверки</h2>
            {verificationLogs.map((log) => (
              <div key={log.id} className="border-b border-[#ECE6DD] py-3 text-[14px]">
                <div className="flex items-start justify-between gap-3">
                  <span className="font-semibold text-[#141210]">{log.statusFrom} → {log.statusTo}</span>
                  <span className="shrink-0 text-[13px] text-[#5C544B]">{new Date(log.createdAt).toLocaleString("ru-RU")}</span>
                </div>
                {log.note && <p className="mt-1 text-[#141210]">{log.note}</p>}
                {log.reviewedBy && <p className="mt-1 text-[13px] text-[#5C544B]">Модератор: {log.reviewedBy.email}</p>}
              </div>
            ))}
          </>
        )}

        {isPending && (
          <p className="mt-6 text-center text-[14px] text-[#5C544B]">
            Нужна помощь?{" "}
            <a href="https://t.me/shapovalovalexey" target="_blank" rel="noopener noreferrer" className="font-medium text-[#0369A1] underline-offset-4 hover:underline">
              Свяжитесь с поддержкой
            </a>
          </p>
        )}
      </div>
    </div>
  );
}
