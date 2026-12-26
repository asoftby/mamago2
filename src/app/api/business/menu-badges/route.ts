import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/server";
import { getMyBusiness } from "@/server/business/getMyBusiness";
import { countBusinessMenuBadges } from "@/server/services/business/businessMenuBadges";

/** Счётчики меню кабинета: два COUNT без загрузки списков. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const business = await getMyBusiness(user.id);
  if (!business) return NextResponse.json({ error: "Business profile not found" }, { status: 404 });
  return NextResponse.json(await countBusinessMenuBadges(business.id), { headers: { "Cache-Control": "private, no-store" } });
}
