import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth/server";
import { canManageActivityById, resolveCanonicalActivityBusinessId } from "@/lib/auth/activityAccess";
import { getPartnerCabinetBusiness, checkUserBusinessPermission } from "@/server/permissions/business-permissions";
import { findBusinessEventSuggestions } from "@/server/services/business/businessEventDuplicates";

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const body = await request.json().catch(() => null);
  if (typeof body?.title !== "string" || body.title.length > 300) return NextResponse.json({ error: "Invalid title" }, { status: 400 });
  const title = body.title.trim();
  if (title.length < 3) return NextResponse.json({ matches: [] });
  const id = typeof body.eventId === "string" ? body.eventId : undefined;
  let businessId: string | null = null;
  if (id) {
    if (!(await canManageActivityById(user, id))) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const row = await prisma.activity.findUnique({ where: { id }, select: { businessId: true, placeId: true, place: { select: { ownerBusinessId: true } } } });
    if (row) businessId = resolveCanonicalActivityBusinessId(row,row.place);
  } else {
    businessId = (await getPartnerCabinetBusiness(user.id))?.id ?? null;
  }
  if (!businessId || !(await checkUserBusinessPermission(user,businessId,"content.update"))) return NextResponse.json({ matches: [] });
  const matches = await findBusinessEventSuggestions(prisma, { businessId, title, excludeId: id });
  return NextResponse.json({ matches }, { headers: { "Cache-Control": "private, no-store" } });
}
