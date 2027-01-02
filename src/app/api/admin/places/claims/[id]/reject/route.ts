import { NextResponse } from "next/server";
import { z } from "zod";
import { rejectPlaceClaim } from "@/server/services/placeClaim.service";
import { notifyPlaceClaimRejected } from "@/server/services/notification.service";
import { handleStaffRequest } from "@/server/services/work/workHttp";

const schema = z.object({ note: z.string().trim().min(1, "Укажите причину отказа").max(1000) });

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleStaffRequest(request, ["ADMIN", "MODERATOR"], async (actor) => {
    const { note } = schema.parse(await request.json());
    const claim = await rejectPlaceClaim((await params).id, actor.id, note);
    await notifyPlaceClaimRejected({ ...claim, note }).catch((error: unknown) => console.error("[place-claim] notification failed", error instanceof Error ? error.name : "unknown"));
    return NextResponse.json({ success: true });
  });
}
