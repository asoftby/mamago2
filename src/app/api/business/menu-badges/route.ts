import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/server";
import { getMyBusiness } from "@/server/business/getMyBusiness";
import { listCabinetBusinesses } from "@/server/permissions/business-permissions";
import { countBusinessMenuBadges } from "@/server/services/business/businessMenuBadges";
import { countWaitingRequestsByBusiness } from "@/server/services/business/otherCompanyRequests";

/**
 * Счётчики меню кабинета: COUNT без загрузки списков.
 * ?companies=1 шлёт только кабинет с несколькими компаниями: остальным лишние запросы не нужны.
 */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const business = await getMyBusiness(user.id);
  if (!business) return NextResponse.json({ error: "Business profile not found" }, { status: 404 });
  const withCompanies = request.nextUrl.searchParams.get("companies") === "1";
  const [badges, otherCompanies] = await Promise.all([
    countBusinessMenuBadges(business.id),
    withCompanies
      ? listCabinetBusinesses(user.id).then((companies) => countWaitingRequestsByBusiness(
          companies.map((company) => company.id).filter((id) => id !== business.id)))
      : {},
  ]);
  return NextResponse.json({ ...badges, otherCompanies }, { headers: { "Cache-Control": "private, no-store" } });
}
