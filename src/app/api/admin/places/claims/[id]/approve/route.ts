import { NextResponse } from "next/server";
import { approvePlaceClaim } from "@/server/services/placeClaim.service";
import { notifyPlaceClaimApproved } from "@/server/services/notification.service";
import { claimApproveSchema } from "@/server/services/sales/salesSchemas";
import { handleStaffRequest } from "@/server/services/work/workHttp";

/** Hands the place over to the applicant; `eventIds` are the events chosen to go along. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleStaffRequest(request, ["ADMIN", "MODERATOR"], async (actor) => {
    const input = claimApproveSchema.parse(await request.json());
    const claim = await approvePlaceClaim((await params).id, actor, input);
    await notifyPlaceClaimApproved(claim).catch((error: unknown) => console.error("[place-claim] notification failed", error instanceof Error ? error.name : "unknown"));
    return NextResponse.json({ success: true });
  });
}
