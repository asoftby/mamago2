import { VerifiedIcon } from "@/components/icons/solar";
import { PayerNotice } from "@/components/business/billing/PayerNotice";
import { AddPublicationButton } from "@/components/business/dashboard/AddPublicationButton";
import { DashboardBillingBlock, type DashboardBilling } from "@/components/business/dashboard/DashboardBillingBlock";
import { DashboardReviews, type DashboardReviewsData } from "@/components/business/dashboard/DashboardReviews";
import { DashboardBookings, type DashboardBooking } from "@/components/business/dashboard/DashboardBookings";
import { NewBusinessDashboard } from "@/components/business/dashboard/NewBusinessDashboard";
import { DashboardPublications } from "@/components/business/dashboard/DashboardPublications";
import type { DashboardPublication } from "@/lib/business/dashboardPublications";

export type DashboardData = {
  businessName: string;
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
export function DashboardClient({ data }: { data: DashboardData }) {
  const { hrefs, newBookingCount } = data;

  return (
    <div className="mx-auto w-full max-w-[720px] space-y-5">
      {/* В кабинет попадают только проверенные: layout отсекает остальных. */}
      <h1 className="break-words text-[28px] font-semibold leading-[1.15] tracking-[-0.02em] text-[#141210] md:text-[32px]">
        {data.businessName}{" "}
        {/* Цвет на самом значке: внутри заголовков span всегда берёт цвет текста. */}
        <span className="inline-block align-[-2px]" title="Проверено">
          <VerifiedIcon className="h-6 w-6 text-[#1E7A46]" />
          <span className="sr-only">Проверено</span>
        </span>
      </h1>

      {data.needsRequisites && <PayerNotice />}

      {data.cardCount === 0 ? (
        <NewBusinessDashboard />
      ) : (
        <>
          <DashboardBookings items={data.bookings} newCount={newBookingCount} href={hrefs.inquiries} />

          {data.publications.length > 0 ? <DashboardPublications items={data.publications} allHref={hrefs.publications} /> : null}

          <DashboardReviews data={data.reviews} href={hrefs.reviews} />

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
