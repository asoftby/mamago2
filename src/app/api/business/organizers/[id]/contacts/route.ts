import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/server";
import prisma from "@/lib/prisma";
import { getMyBusiness } from "@/server/business/getMyBusiness";
import { updateOwnOrganizerContacts } from "@/lib/business/ownOrganizerContacts";

/**
 * PATCH /api/business/organizers/[id]/contacts
 *
 * Партнёр (OWNER/MANAGER подтверждённого бизнеса) обновляет телефон, сайт и
 * Instagram организатора, привязанного к своему бизнесу. Чужие организаторы
 * и организаторы без привязки не меняются (403).
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const business = await getMyBusiness(user.id);
    if (!business || business.verificationStatus !== "APPROVED") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { id } = await params;
    const body: unknown = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Invalid body" }, { status: 400 });
    }

    const result = await updateOwnOrganizerContacts(prisma, {
      organizerId: id,
      businessId: business.id,
      input: body as Record<string, unknown>,
    });

    if (result.status === "invalid") {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    if (result.status === "forbidden") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    return NextResponse.json({ organizer: result.organizer });
  } catch (error) {
    console.error("[business/organizers/contacts] Error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
