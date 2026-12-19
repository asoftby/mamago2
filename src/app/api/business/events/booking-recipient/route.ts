import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth/server";
import { canManageActivityById, coalesceActivityBusinessIdFromPlace } from "@/lib/auth/activityAccess";
import { resolveActivityBusinessIdForCreate, resolveActivityBusinessIdForPatch } from "@/lib/auth/activityBusinessResolution";
import { checkUserBusinessPermission, getPartnerCabinetBusiness, isPlatformContentStaff } from "@/server/permissions/business-permissions";

const privateHeaders = { "Cache-Control": "private, no-store" };

/** Read-only wizard preview; server ownership rules, never Organizer contact data. */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const eventId = request.nextUrl.searchParams.get("eventId");
  const placeId = request.nextUrl.searchParams.get("placeId");
  if ((eventId && eventId.length > 128) || (placeId && placeId.length > 128)) {
    return NextResponse.json({ error: "Invalid selection" }, { status: 400 });
  }
  const staff = isPlatformContentStaff(user.role);
  const cabinet = await getPartnerCabinetBusiness(user.id);
  if (!staff && !cabinet) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const event = eventId ? await prisma.activity.findFirst({
    where: { id: eventId, type: "EVENT", status: { not: "DELETED" } },
    select: { businessId: true, ownerUserId: true, placeId: true },
  }) : null;
  if (eventId && (!event || !(await canManageActivityById(user, eventId)))) {
    return NextResponse.json({ error: "Event not found" }, { status: 404 });
  }

  const changedPlace = Boolean(placeId && (!event || placeId !== event.placeId));
  const place = changedPlace && placeId ? await prisma.place.findUnique({
    where: { id: placeId }, select: { ownerBusinessId: true },
  }) : null;
  if (changedPlace && !place) return NextResponse.json({ error: "Place not found" }, { status: 404 });

  let recipientId: string | null;
  if (event) {
    // An unchanged location preserves the actual saved recipient. For a changed
    // location, mirror the existing PATCH rule, not the editor's own cabinet.
    if (changedPlace) {
      recipientId = coalesceActivityBusinessIdFromPlace(place, event.businessId);
    } else {
      const authorBusiness = !event.businessId ? await prisma.business.findUnique({
        where: { ownerUserId: event.ownerUserId }, select: { id: true },
      }) : null;
      recipientId = resolveActivityBusinessIdForPatch({
        existingBusinessId: event.businessId, authorBusinessId: authorBusiness?.id ?? null,
      });
    }
  } else {
    const authorBusiness = staff && !place?.ownerBusinessId ? await prisma.business.findUnique({
      where: { ownerUserId: user.id }, select: { id: true },
    }) : null;
    recipientId = resolveActivityBusinessIdForCreate({
      placeOwnerBusinessId: place?.ownerBusinessId,
      requestedBusinessId: null,
      userBusinessId: staff ? authorBusiness?.id : cabinet?.id,
    });
  }
  if (recipientId && !staff && recipientId !== cabinet?.id &&
      !(await checkUserBusinessPermission(user, recipientId, event ? "content.update" : "content.create"))) {
    return NextResponse.json({ error: "Recipient unavailable" }, { status: 403 });
  }
  const recipient = recipientId ? await prisma.business.findUnique({
    where: { id: recipientId }, select: { name: true, operationalStatus: true },
  }) : null;
  return NextResponse.json({ recipient: recipient ? {
    name: recipient.name,
    active: recipient.operationalStatus === "ACTIVE",
    inCurrentCabinet: recipientId === cabinet?.id,
  } : null }, { headers: privateHeaders });
}
