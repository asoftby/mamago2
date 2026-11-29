import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isDeferredPublicFeatureEnabled } from "@/lib/config/publicReleaseScope";
import { getCurrentUser } from "@/lib/auth/server";
import { checkRateLimit } from "@/lib/security/rateLimit";
import { partyRouteError, privatePartyResponse } from "@/server/birthday/partyRouteResponses";
import { agreePartyPlan } from "@/server/birthday/partyAgreePlan.service";

const bodySchema = z.object({ version: z.number().int().min(0) }).strict();

/** Parent confirms the final party plan once every requested service is confirmed. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!isDeferredPublicFeatureEnabled("birthdayBuilder")) {
    return NextResponse.json({ error: "Not found" }, { status: 404, headers: { "Cache-Control": "private, no-store" } });
  }
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Требуется вход" }, { status: 401 });
    const limit = await checkRateLimit("party_agree:" + user.id, 10, 10 * 60_000);
    if (!limit.allowed) return NextResponse.json({ error: "Слишком много запросов" }, { status: 429 });
    const body = bodySchema.parse(await request.json());
    const { id } = await params;
    return privatePartyResponse(await agreePartyPlan(user.id, id, body.version));
  } catch (error) {
    return partyRouteError(error);
  }
}
