import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/server";
import { checkRateLimit } from "@/lib/security/rateLimit";
import { getMyBusiness } from "@/server/business/getMyBusiness";
import { revealPartyContacts } from "@/server/birthday/partyContacts.service";
import { partyRouteError, privatePartyResponse } from "@/server/birthday/partyRouteResponses";

/** POST, not GET: every call is a logged disclosure of the parent's contacts. */
export async function POST(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Требуется вход" }, { status: 401 });
    const { id } = await params;
    const business = await getMyBusiness(user.id, id);
    if (!business || business.operationalStatus !== "ACTIVE") {
      return NextResponse.json({ error: "Бизнес недоступен" }, { status: 403 });
    }
    const limit = await checkRateLimit(`party_contacts:${user.id}`, 60, 10 * 60 * 1000);
    if (!limit.allowed) return NextResponse.json({ error: "Слишком много запросов" }, { status: 429 });
    return privatePartyResponse(
      await revealPartyContacts({ businessId: business.id, actorUserId: user.id, requestId: id }), 200);
  } catch (error) {
    return partyRouteError(error);
  }
}
