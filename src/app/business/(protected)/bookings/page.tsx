import { getCurrentUser } from "@/lib/auth/server";
import { redirect } from "next/navigation";
import { getCurrentRequestRoutingContext } from "@/lib/routing/requestContext";
import { buildSurfaceRedirectDestination } from "@/lib/routing/surface";
import { BusinessSectionHeader } from "@/components/business/sections/BusinessSectionHeader";
import { buildBookingLinkQuery, COMPANY_RESOLVED_PARAM } from "@/lib/business/bookingLinkQuery";
import { getMyBusiness } from "@/server/business/getMyBusiness";
import { BookingsView } from "./BookingsView";
import { OpenBookingCompany } from "./OpenBookingCompany";

export default async function BusinessBookingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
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

  // Ссылка из уведомления может вести на заявку другой компании: сначала открываем её компанию.
  const params = await searchParams;
  const link = buildBookingLinkQuery(params);
  const bookingId = link.get("request") ?? link.get("id");
  if (bookingId && !params[COMPANY_RESOLVED_PARAM]) {
    const [owner, current] = await Promise.all([getMyBusiness(user.id, bookingId), getMyBusiness(user.id)]);
    if (owner?.operationalStatus === "ACTIVE" && owner.id !== current?.id) {
      return <OpenBookingCompany href={`/api/business/active-company?${link}`} />;
    }
  }

  return (
    <div className="space-y-6">
      <BusinessSectionHeader
        title="Записи и заказы"
      />
      <BookingsView />
    </div>
  );
}
