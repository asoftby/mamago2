import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isDeferredPublicFeatureEnabled } from "@/lib/config/publicReleaseScope";
import { getCurrentUser } from "@/lib/auth/server";
import { checkRateLimit } from "@/lib/security/rateLimit";
import { partyRouteError, privatePartyResponse } from "@/server/birthday/partyRouteResponses";
import { choosePartyAlternative } from "@/server/birthday/partyAlternative.service";

const bodySchema = z.object({
  offerId: z.string().min(1).max(64),
  expectedVersion: z.number().int().min(0),
}).strict();

/** Parent picks one other performer for a declined, expired or closed party service. */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; itemId: string }> },
) {
  if (!isDeferredPublicFeatureEnabled("birthdayBuilder")) {
    return NextResponse.json({ error: "Not found" }, { status: 404, headers: { "Cache-Control": "private, no-store" } });
  }
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Требуется вход" }, { status: 401 });
    const limit = await checkRateLimit("party_alternative:" + user.id, 10, 10 * 60_000);
    if (!limit.allowed) return NextResponse.json({ error: "Слишком много запросов" }, { status: 429 });
    const body = bodySchema.parse(await request.json());
    const { id, itemId } = await params;
    return privatePartyResponse(await choosePartyAlternative({
      ownerUserId: user.id, partyId: id, itemId,
      offerId: body.offerId, expectedVersion: body.expectedVersion,
    }));
  } catch (error) {
    return partyRouteError(error);
  }
}
