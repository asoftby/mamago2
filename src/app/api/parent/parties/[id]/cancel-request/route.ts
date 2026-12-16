import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isDeferredPublicFeatureEnabled } from "@/lib/config/publicReleaseScope";
import { getCurrentUser } from "@/lib/auth/server";
import { checkRateLimit } from "@/lib/security/rateLimit";
import { partyRouteError, privatePartyResponse } from "@/server/birthday/partyRouteResponses";
import { requestPartyCancellation } from "@/server/birthday/partyCancelRequest.service";

const bodySchema = z.object({ comment: z.string().trim().max(500).optional() }).strict();

/** Parent asks confirming performers to cancel; the booking itself is not changed. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!isDeferredPublicFeatureEnabled("birthdayBuilder")) {
    return NextResponse.json({ error: "Not found" }, { status: 404, headers: { "Cache-Control": "private, no-store" } });
  }
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Требуется вход" }, { status: 401 });
    const limit = await checkRateLimit("party_cancel_request:" + user.id, 5, 10 * 60_000);
    if (!limit.allowed) return NextResponse.json({ error: "Слишком много запросов" }, { status: 429 });
    const body = bodySchema.parse(await request.json().catch(() => ({})));
    const { id } = await params;
    return privatePartyResponse(await requestPartyCancellation({
      ownerUserId: user.id, partyId: id, comment: body.comment || null,
    }));
  } catch (error) {
    return partyRouteError(error);
  }
}
