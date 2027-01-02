import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/server";
import { getMyBusiness } from "@/server/business/getMyBusiness";
import { cancelConfirmedPartyRequest } from "@/server/birthday/partyBusinessCancel.service";
import { partyRouteError, privatePartyResponse } from "@/server/birthday/partyRouteResponses";

const schema = z.object({ reason: z.string().trim().min(5, "Укажите причину (от 5 символов)").max(500) }).strict();

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Требуется вход" }, { status: 401 });
    const { id } = await params;
    const business = await getMyBusiness(user.id, id);
    if (!business || business.operationalStatus !== "ACTIVE") {
      return NextResponse.json({ error: "Бизнес недоступен" }, { status: 403 });
    }
    const body = schema.parse(await request.json());
    const result = await cancelConfirmedPartyRequest({
      businessId: business.id, actorUserId: user.id, requestId: id, reason: body.reason,
    });
    return privatePartyResponse(result, result.alreadyCancelled ? 200 : 201);
  } catch (error) {
    return partyRouteError(error);
  }
}
