import { NextResponse } from "next/server";
import { isDeferredPublicFeatureEnabled } from "@/lib/config/publicReleaseScope";
import { getCurrentUser } from "@/lib/auth/server";
import { prisma } from "@/lib/prisma";
import { partyContactPrefill } from "@/server/birthday/partyContactPrefill";
import { partyRouteError, privatePartyResponse } from "@/server/birthday/partyRouteResponses";

/** Contact name/phone for the builder's last step, so the parent isn't asked again. */
export async function GET() {
  if (!isDeferredPublicFeatureEnabled("birthdayBuilder")) {
    return NextResponse.json({ error: "Not found" }, { status: 404, headers: { "Cache-Control": "private, no-store" } });
  }
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Требуется вход" }, { status: 401 });
    // One bounded query on the (ownerUserId, status) index prefix.
    const lastParty = await prisma.partyOrder.findFirst({
      where: { ownerUserId: user.id, contactPhone: { not: null } },
      orderBy: { updatedAt: "desc" },
      select: { contactName: true, contactPhone: true },
    });
    return privatePartyResponse(partyContactPrefill(user, lastParty));
  } catch (error) {
    return partyRouteError(error);
  }
}
