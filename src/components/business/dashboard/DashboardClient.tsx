import type { ReactNode } from "react";
import { VerifiedIcon } from "@/components/icons/solar";
import { PayerNotice } from "@/components/business/billing/PayerNotice";
import { AddPublicationButton } from "@/components/business/dashboard/AddPublicationButton";
import { DashboardBillingBlock, type DashboardBilling } from "@/components/business/dashboard/DashboardBillingBlock";
import { DashboardReviews, type DashboardReviewsData } from "@/components/business/dashboard/DashboardReviews";
import { DashboardBookings, type DashboardBooking } from "@/components/business/dashboard/DashboardBookings";
import { NewBusinessDashboard } from "@/components/business/dashboard/NewBusinessDashboard";
import { DashboardPublications } from "@/components/business/dashboard/DashboardPublications";
import { BoostLauncher } from "@/components/business/promotion/BoostLauncher";
import { BusinessReputationBlock } from "@/components/business/dashboard/BusinessReputationBlock";
import { DashboardLearning } from "@/components/business/dashboard/DashboardLearning";
import { DashboardResults, type DashboardResultsData } from "@/components/business/dashboard/DashboardResults";
import { DASHBOARD_PILL } from "@/components/business/dashboard/dashboardPill";
import { BUSINESS_DASHBOARD_MVP } from "@/config/businessDashboardMvp";
import type { DashboardPublication } from "@/lib/business/dashboardPublications";

export type DashboardData = {
  businessName: string;
  verified: boolean;
  /** Первый визит нового бизнеса: обучение открывается само. */
  tourAutoOpen: boolean;
  results: DashboardResultsData & { label: string };
  /** Есть что поднять бесплатно прямо сейчас. */
  freeBoost: boolean;
  /** Все карточки: места, события и предложения, включая черновики. */
  cardCount: number;
  newBookingCount: number;
  publications: DashboardPublication[];
  bookings: DashboardBooking[];
  reviews: DashboardReviewsData;
  /** Владельцу без реквизитов плательщика счёт выставить нельзя. */
  needsRequisites: boolean;
  /** null — участник команды без доступа к деньгам. */
  billing: DashboardBilling | null;
  hrefs: {
    inquiries: string;
    publications: string;
    reviews: string;
    billing: string;
    plan: string;
  };
};

/** Главная кабинета: что ждёт ответа и куда перейти. Подробности живут в самих разделах. */
export function DashboardClient({ data, verification, assistant }: {
  data: DashboardData;
  /** Напоминание, пока бизнес не подтверждён. */
  verification?: ReactNode;
  /** Рекомендации по публикациям; загружаются отдельно от страницы. */
  assistant?: ReactNode;
}) {
  const { hrefs, newBookingCount } = data;

  return (
    <div className="mx-auto w-full max-w-[720px] space-y-5">
      <h1 className="break-words text-[28px] font-semibold leading-[1.15] tracking-[-0.02em] text-[#141210] md:text-[32px]">
        {data.businessName}{" "}
        {/* Цвет на самом значке: внутри заголовков span всегда берёт цвет текста. */}
        {data.verified ? (
          <span className="inline-block align-[-2px]" title="Проверено">
            <VerifiedIcon className="h-6 w-6 text-[#1E7A46]" />
            <span className="sr-only">Проверено</span>
          </span>
        ) : null}
      </h1>
      {data.verified ? null : verification}
      <DashboardLearning autoOpen={data.tourAutoOpen} />

      {data.needsRequisites && <PayerNotice />}

      {data.cardCount === 0 ? (
        <NewBusinessDashboard />
      ) : (
        <>
          <DashboardBookings items={data.bookings} newCount={newBookingCount} href={hrefs.inquiries} />

          <DashboardResults key={data.results.label} data={data.results} />

          {data.publications.length > 0 ? <DashboardPublications items={data.publications} allHref={hrefs.publications} periodLabel={data.results.label} /> : null}

          {data.freeBoost ? (
            <section aria-label="Бесплатное продвижение" className="flex items-center justify-between gap-3 rounded-[20px] bg-[#F6F1E9] px-5 py-4">
              <p className="text-[15px] text-[#141210]">Одну публикацию можно поднять бесплатно на 24 часа</p>
              <BoostLauncher className={`${DASHBOARD_PILL} shrink-0 bg-white`}>Выбрать</BoostLauncher>
            </section>
          ) : null}

          {assistant}

          <DashboardReviews data={data.reviews} href={hrefs.reviews} />

          {BUSINESS_DASHBOARD_MVP.businessReputationUiEnabled ? <BusinessReputationBlock /> : null}

          {data.billing ? <DashboardBillingBlock billing={data.billing} planHref={hrefs.plan} balanceHref={hrefs.billing} /> : null}

          {/* Всегда под рукой: кнопка держится у нижнего края экрана. */}
          <div className="sticky bottom-0 z-10 -mx-4 bg-gradient-to-t from-white via-white/95 to-transparent px-4 pb-[max(env(safe-area-inset-bottom),12px)] pt-3 sm:-mx-6 sm:px-6">
            <AddPublicationButton />
          </div>
        </>
      )}
    </div>
  );
}
